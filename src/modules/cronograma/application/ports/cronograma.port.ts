import type { Prisma } from '@prisma/client';
import type { EstadoCronograma } from '../../domain/enums/estado-cronograma.enum';

/** Lo que la cohorte necesita saber de un cronograma para asociarlo (RF-124). */
export interface CronogramaParaAsociar {
  nombre: string;
  estado: EstadoCronograma;
  esBase: boolean;
  /** Primera fecha de la plantilla (`YYYY-MM-DD`), o null si no tiene unidades. */
  inicioPlantilla: string | null;
  /** Última fecha de la plantilla (`YYYY-MM-DD`), o null si no tiene unidades. */
  finPlantilla: string | null;
}

export abstract class CronogramaPort {
  abstract obtenerParaAsociar(
    tx: Prisma.TransactionClient,
    idCronograma: string,
  ): Promise<CronogramaParaAsociar | null>;

  abstract listarIdsUnidadesEnOrden(
    tx: Prisma.TransactionClient,
    idCronograma: string,
  ): Promise<string[]>;
}
