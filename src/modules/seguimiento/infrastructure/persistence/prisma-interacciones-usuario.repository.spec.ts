import type { PrismaService } from '../../../../../prisma/prisma.service';
import type { InteraccionesGamificacionPort } from '../../application/ports/interacciones-usuario.port';
import { PrismaInteraccionesUsuarioRepository } from './prisma-interacciones-usuario.repository';

describe('PrismaInteraccionesUsuarioRepository', () => {
  const crear = (filas: string[], m06: string[] = []) => {
    const $queryRaw = jest
      .fn<Promise<{ dia: string }[]>, unknown[]>()
      .mockResolvedValue(filas.map((dia) => ({ dia })));
    const diasM06 = jest.fn().mockResolvedValue(m06);
    const gamificacion: InteraccionesGamificacionPort = {
      diasConInteraccion: diasM06,
      instantesConInteraccion: jest.fn().mockResolvedValue([]),
    };
    return {
      $queryRaw,
      diasM06,
      repo: new PrismaInteraccionesUsuarioRepository(
        { $queryRaw } as unknown as PrismaService,
        gamificacion,
      ),
    };
  };

  it('une chat, diario y M-06 sin duplicados y en orden', async () => {
    const { repo } = crear(
      ['2026-12-03', '2026-12-01'],
      ['2026-12-03', '2026-12-02'],
    );
    await expect(repo.diasConInteraccion('u1', '2026-12-10')).resolves.toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
  });

  it('M-06 vacío no cambia el resultado y recibe el mismo usuario y tope', async () => {
    const { repo, diasM06 } = crear(['2026-12-01']);
    await expect(repo.diasConInteraccion('u1', '2026-12-10')).resolves.toEqual([
      '2026-12-01',
    ]);
    expect(diasM06).toHaveBeenCalledWith('u1', '2026-12-10');
  });

  it('entrega los instantes de chat y diario del usuario hasta el tope', async () => {
    const instante = new Date('2026-12-21T10:00:00-05:00');
    const hasta = new Date('2026-12-21T18:57:00-05:00');
    const { repo, $queryRaw } = crear([]);
    $queryRaw.mockResolvedValue([{ instante }] as never);
    await expect(repo.instantesConInteraccion('u1', hasta)).resolves.toEqual([
      instante,
    ]);
    const [sql, ...valores] = $queryRaw.mock.calls[0] as [
      string[],
      ...unknown[],
    ];
    expect(sql.join('?')).toContain('seguimiento.sesiones_chat');
    expect(sql.join('?')).toContain('seguimiento.entradas_diario');
    expect(sql.join('?')).toContain('seguimiento.variables_sesion');
    expect(valores).toEqual(['u1', 'u1', 'u1', hasta]);
  });

  it('consulta el día de Colombia y solo del usuario pedido', async () => {
    const { repo, $queryRaw } = crear([]);
    await repo.diasConInteraccion('u1', '2026-12-10');
    const [sql, ...valores] = $queryRaw.mock.calls[0] as [
      string[],
      ...unknown[],
    ];
    expect(sql.join('?')).toContain("AT TIME ZONE 'America/Bogota'");
    expect(sql.join('?')).toContain('seguimiento.variables_sesion');
    expect(valores).toEqual(['u1', 'u1', 'u1', '2026-12-10']);
  });
});
