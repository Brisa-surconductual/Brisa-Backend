import type { Prisma } from '@prisma/client';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import type { AccionAuditable } from '../../domain/results/accion-auditable';
import type { ContextoAuditoria } from '../../domain/results/contexto-auditoria';
import type { EntradaBitacora } from '../../domain/results/entrada-bitacora';
import { CursorBitacoraInvalidoException } from '../exceptions/cursor-bitacora-invalido.exception';
import { LimiteBitacoraInvalidoException } from '../exceptions/limite-bitacora-invalido.exception';
import type { BitacoraRepository } from '../ports/auditoria.port';
import type { AuditoriaService } from '../services/auditoria.service';
import { ConsultarBitacoraUseCase } from './consultar-bitacora.use-case';

const CTX: ContextoAuditoria = {
  idUsuario: 'e37c76d5-933c-4da6-9efe-be72a425fea9',
  idSesion: 'd49cb8b3-b36f-4914-9377-51161f580d55',
  direccionIp: '127.0.0.1',
};
const ACCION = {
  accion: 'ACCESO_MODULO',
  recurso: 'BITACORA_AUDITORIA',
} as AccionAuditable;
const TX = {} as Prisma.TransactionClient;
const CURSOR = '6f0c3c9e-8f5a-4c55-9d43-0a1b2c3d4e5f';

function entrada(id: string, actor: EntradaBitacora['actor']): EntradaBitacora {
  return {
    id_auditoria: id,
    accion: 'ACCESO_MODULO',
    recurso_afectado: 'BITACORA_AUDITORIA',
    id_recurso: null,
    direccion_ip: '127.0.0.1',
    marca_temporal: new Date('2026-11-30T15:00:00Z'),
    estado_accion: 'EXITOSA',
    actor,
  };
}

const COORDINADOR = entrada('a1', {
  rol: Rol.COORDINADOR_PSI,
  correo_electronico: 'coordinacion@usco.edu.co',
});
const ESTUDIANTE = entrada('a2', {
  rol: Rol.ESTUDIANTE,
  codigo_participante: 'P-1A2B3C4D',
});
const SIN_IDENTIDAD = entrada('a3', null);

describe('ConsultarBitacoraUseCase (RF-123)', () => {
  const listar = jest.fn<
    ReturnType<BitacoraRepository['listar']>,
    Parameters<BitacoraRepository['listar']>
  >();
  const ejecutar = jest.fn(
    (
      _ctx: ContextoAuditoria,
      _accion: AccionAuditable,
      operacion: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => operacion(TX),
  );
  const useCase = new ConsultarBitacoraUseCase(
    { listar } as unknown as BitacoraRepository,
    { ejecutar } as unknown as AuditoriaService,
  );

  beforeEach(() => {
    listar.mockReset();
    ejecutar.mockClear();
  });

  it('devuelve cada entrada con su actor tal cual', async () => {
    listar.mockResolvedValue([COORDINADOR, ESTUDIANTE, SIN_IDENTIDAD]);

    const resultado = await useCase.execute(CTX, ACCION, undefined, undefined);

    expect(resultado).toEqual({
      data: [COORDINADOR, ESTUDIANTE, SIN_IDENTIDAD],
      meta: { hay_mas: false, siguiente_cursor: null },
    });
    expect(listar.mock.calls).toEqual([[TX, null, 21]]);
    expect(ejecutar.mock.calls[0].slice(0, 2)).toEqual([CTX, ACCION]);
  });

  it('el paginado no cambia: pide uno de más y corta en el límite', async () => {
    listar.mockResolvedValue([COORDINADOR, ESTUDIANTE, SIN_IDENTIDAD]);

    const resultado = await useCase.execute(CTX, ACCION, CURSOR, '2');

    expect(resultado).toEqual({
      data: [COORDINADOR, ESTUDIANTE],
      meta: { hay_mas: true, siguiente_cursor: 'a2' },
    });
    expect(listar.mock.calls).toEqual([[TX, CURSOR, 3]]);
  });

  it('rechaza un cursor que no es UUID', async () => {
    await expect(
      useCase.execute(CTX, ACCION, 'no-uuid', undefined),
    ).rejects.toBeInstanceOf(CursorBitacoraInvalidoException);
    expect(listar).not.toHaveBeenCalled();
  });

  it.each(['0', '101', 'abc'])('rechaza el límite %s', async (limite) => {
    await expect(
      useCase.execute(CTX, ACCION, undefined, limite),
    ).rejects.toBeInstanceOf(LimiteBitacoraInvalidoException);
  });
});
