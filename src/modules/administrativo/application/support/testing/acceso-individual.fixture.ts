import type { Prisma } from '@prisma/client';
import { ModalidadAccesoIndividual } from '../../../domain/enums/modalidad-acceso-individual.enum';
import type { ConfiguracionAccesoIndividualRepository } from '../../../domain/repositories/configuracion-acceso-individual.repository';
import type { PermisosIndividualesRepository } from '../../../domain/repositories/permisos-individuales.repository';
import type { BitacoraRepository } from '../../ports/auditoria.port';
import { VerificarAccesoIndividualUseCase } from '../../use-cases/acceso-individual/verificar-acceso-individual.use-case';

/**
 * Caso de uso real de verificación con la persistencia simulada. `vigente`
 * responde si hay permiso; `fijarModalidad` cambia la modalidad vigente.
 */
export function accesoIndividualPrueba() {
  const vigente = jest.fn<Promise<boolean>, [string, unknown, string]>();
  let modalidad: ModalidadAccesoIndividual =
    ModalidadAccesoIndividual.POR_PERMISO;
  const useCase = new VerificarAccesoIndividualUseCase(
    {
      obtener: () => Promise.resolve({ modalidad }),
    } as unknown as ConfiguracionAccesoIndividualRepository,
    {
      tieneVigente: (
        _tx: unknown,
        idUsuario: string,
        participante: unknown,
        alcance: string,
      ) => vigente(idUsuario, participante, alcance),
    } as unknown as PermisosIndividualesRepository,
    {
      enTransaccion: <T>(op: (tx: Prisma.TransactionClient) => Promise<T>) =>
        op({} as Prisma.TransactionClient),
    } as unknown as BitacoraRepository,
  );
  return {
    vigente,
    fijarModalidad: (valor: ModalidadAccesoIndividual) => {
      modalidad = valor;
    },
    provider: {
      provide: VerificarAccesoIndividualUseCase,
      useValue: useCase,
    },
  };
}
