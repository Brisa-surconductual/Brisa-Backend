import type { Prisma } from '@prisma/client';
import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';
import type { ModalidadAccesoIndividual } from '../enums/modalidad-acceso-individual.enum';
import type { ConfiguracionAccesoIndividual } from '../results/configuracion-acceso-individual';

/** Fila única de la configuración; la fija la migración. */
export const ID_CONFIGURACION_ACCESO_INDIVIDUAL =
  '00000000-0000-4000-8000-000000000004';

/** No se pudo leer o guardar la modalidad de acceso individual. */
export class PersistenciaAccesoIndividualException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible completar la operación sobre la modalidad de acceso individual.',
      'ERROR_PERSISTENCIA_ACCESO_INDIVIDUAL',
      cause,
    );
  }
}

/** Puerto de persistencia de la modalidad global de acceso individual. */
export abstract class ConfiguracionAccesoIndividualRepository {
  /** `bloquear` toma la fila `FOR UPDATE` para cambiarla sin carreras. */
  abstract obtener(
    tx: Prisma.TransactionClient,
    bloquear: boolean,
  ): Promise<ConfiguracionAccesoIndividual>;

  abstract actualizar(
    tx: Prisma.TransactionClient,
    modalidad: ModalidadAccesoIndividual,
    idUsuario: string,
  ): Promise<ConfiguracionAccesoIndividual>;
}
