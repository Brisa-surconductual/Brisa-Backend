import type { Prisma } from '@prisma/client';
import { ID_CONFIGURACION_ACCESO_INDIVIDUAL } from '../../../domain/repositories/configuracion-acceso-individual.repository';
import type { ContextoAuditoria } from '../../../domain/results/contexto-auditoria';
import type { BitacoraRepository } from '../../ports/auditoria.port';
import type { AuditoriaService } from '../../services/auditoria.service';
import { CambiarModalidadAccesoUseCase } from './cambiar-modalidad-acceso.use-case';

describe('CambiarModalidadAccesoUseCase', () => {
  const tx = {} as Prisma.TransactionClient;
  const ctx: ContextoAuditoria = {
    idUsuario: 'c0000000-0000-4000-8000-000000000001',
    idSesion: null,
    direccionIp: '127.0.0.1',
  };
  const fecha = new Date('2026-12-10T05:00:00Z');
  const obtener = jest.fn();
  const actualizar = jest.fn();
  const registrar = jest.fn();
  const useCase = new CambiarModalidadAccesoUseCase(
    { obtener, actualizar },
    {
      enTransaccion: (op: (t: typeof tx) => unknown) => op(tx),
    } as unknown as BitacoraRepository,
    { registrar } as unknown as AuditoriaService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    obtener.mockResolvedValue({
      modalidad: 'ABIERTA',
      fecha_actualizacion: fecha,
      correo_actualizador: null,
    });
    actualizar.mockResolvedValue({
      modalidad: 'POR_PERMISO',
      fecha_actualizacion: new Date('2026-12-11T05:00:00Z'),
      correo_actualizador: 'coord@usco.edu.co',
    });
  });

  it('cambia la modalidad y la audita en la misma transacción (R6)', async () => {
    await expect(useCase.execute(ctx, 'POR_PERMISO')).resolves.toEqual({
      modalidad: 'POR_PERMISO',
      modalidad_anterior: 'ABIERTA',
      cambio: true,
      fecha_actualizacion: '2026-12-11T05:00:00.000Z',
    });
    expect(obtener).toHaveBeenCalledWith(tx, true);
    expect(actualizar).toHaveBeenCalledWith(tx, 'POR_PERMISO', ctx.idUsuario);
    expect(registrar).toHaveBeenCalledWith(
      ctx,
      {
        accion: 'CAMBIO_MODALIDAD_ACCESO',
        recurso: 'CONFIGURACION_ACCESO_INDIVIDUAL',
        idRecurso: ID_CONFIGURACION_ACCESO_INDIVIDUAL,
        severidad: 'ALTA',
        estado: 'EXITOSA',
        detalle: {
          modalidad_anterior: 'ABIERTA',
          modalidad_nueva: 'POR_PERMISO',
        },
      },
      { modo: 'SINCRONO', tx },
    );
  });

  it('no escribe nada si ya es la modalidad vigente (R7)', async () => {
    await expect(useCase.execute(ctx, 'ABIERTA')).resolves.toEqual({
      modalidad: 'ABIERTA',
      modalidad_anterior: 'ABIERTA',
      cambio: false,
      fecha_actualizacion: fecha.toISOString(),
    });
    expect(actualizar).not.toHaveBeenCalled();
    expect(registrar).not.toHaveBeenCalled();
  });

  it('propaga el fallo de la bitácora para que la transacción se revierta', async () => {
    registrar.mockRejectedValue(new Error('bitácora'));
    await expect(useCase.execute(ctx, 'POR_PERMISO')).rejects.toThrow(
      'bitácora',
    );
  });
});
