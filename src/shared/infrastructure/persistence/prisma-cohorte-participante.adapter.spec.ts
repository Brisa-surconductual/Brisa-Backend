import { PrismaService } from '../../../../prisma/prisma.service';
import { PrismaCohorteParticipanteAdapter } from './prisma-cohorte-participante.adapter';

interface Consulta {
  sql: string;
  values: unknown[];
}

describe('PrismaCohorteParticipanteAdapter', () => {
  const queryRaw = jest.fn<Promise<unknown>, [Consulta]>();
  const adapter = new PrismaCohorteParticipanteAdapter({
    $queryRaw: queryRaw,
  } as unknown as PrismaService);
  const id = 'a0000000-0000-4000-8000-00000000000a';
  const otro = 'a0000000-0000-4000-8000-00000000000b';
  const fila = (clave: string) => ({
    clave,
    id_cohorte: 'c1',
    nombre_cohorte: 'Cohorte 2027-1',
  });

  beforeEach(() => queryRaw.mockReset().mockResolvedValue([]));

  it('solo considera la membresía vigente de una cohorte activa', async () => {
    await adapter.porIdsUsuario([id]);

    const { sql } = queryRaw.mock.calls[0][0];
    expect(sql).toContain("cp.estado IN ('ACTIVO', 'PENDIENTE_VALIDACION')");
    expect(sql).toContain('cp.fecha_retiro IS NULL');
    expect(sql).toContain("c.estado = 'ACTIVA'");
    expect(sql).toContain('c.fecha_eliminacion IS NULL');
  });

  it('resuelve varios participantes con una sola consulta', async () => {
    queryRaw.mockResolvedValue([fila(id)]);

    const resultado = await adapter.porIdsUsuario([id, otro, id]);

    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(queryRaw.mock.calls[0][0].values).toEqual([id, otro]);
    expect(resultado.get(id)).toEqual({
      id_cohorte: 'c1',
      nombre_cohorte: 'Cohorte 2027-1',
    });
    expect(resultado.get(otro)).toBeUndefined();
  });

  it('devuelve las claves tal como se pidieron aunque vengan en mayúsculas', async () => {
    queryRaw.mockResolvedValue([fila(id)]);

    const resultado = await adapter.porIdsUsuario([id.toUpperCase()]);

    expect(resultado.get(id.toUpperCase())?.id_cohorte).toBe('c1');
  });

  it('busca por código de participante sin crear seudónimos', async () => {
    queryRaw.mockResolvedValue([fila('P-1A2B3C4D')]);

    const resultado = await adapter.porCodigos(['P-1A2B3C4D']);

    const { sql, values } = queryRaw.mock.calls[0][0];
    expect(sql).toContain('administrativo.seudonimos_participante');
    expect(sql).not.toMatch(/fn_obtener_codigo_participante|INSERT/);
    expect(values).toEqual(['P-1A2B3C4D']);
    expect(resultado.get('P-1A2B3C4D')?.nombre_cohorte).toBe('Cohorte 2027-1');
  });

  it('sin participantes no consulta la base', async () => {
    expect((await adapter.porIdsUsuario([])).size).toBe(0);
    expect((await adapter.porCodigos([])).size).toBe(0);
    expect(queryRaw).not.toHaveBeenCalled();
  });
});
