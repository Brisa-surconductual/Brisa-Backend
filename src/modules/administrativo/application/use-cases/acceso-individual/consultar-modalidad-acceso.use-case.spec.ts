import type { Prisma } from '@prisma/client';
import type { ConfiguracionAccesoIndividualRepository } from '../../../domain/repositories/configuracion-acceso-individual.repository';
import type { BitacoraRepository } from '../../ports/auditoria.port';
import { ConsultarModalidadAccesoUseCase } from './consultar-modalidad-acceso.use-case';

describe('ConsultarModalidadAccesoUseCase', () => {
  const tx = {} as Prisma.TransactionClient;
  const obtener = jest.fn();
  const useCase = new ConsultarModalidadAccesoUseCase(
    { obtener } as unknown as ConfiguracionAccesoIndividualRepository,
    {
      enTransaccion: (op: (t: typeof tx) => unknown) => op(tx),
    } as unknown as BitacoraRepository,
  );

  it('devuelve la modalidad vigente sin bloquear la fila', async () => {
    obtener.mockResolvedValue({
      modalidad: 'ABIERTA',
      fecha_actualizacion: new Date('2026-12-10T05:00:00Z'),
      correo_actualizador: null,
    });
    await expect(useCase.execute()).resolves.toEqual({
      modalidad: 'ABIERTA',
      fecha_actualizacion: '2026-12-10T05:00:00.000Z',
      actualizado_por: null,
    });
    expect(obtener).toHaveBeenCalledWith(tx, false);
  });
});
