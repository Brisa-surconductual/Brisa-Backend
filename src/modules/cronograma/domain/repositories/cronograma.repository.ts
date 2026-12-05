import { Cronograma } from '../entities/cronograma.entity';

export abstract class CronogramaRepository {
  abstract buscarBaseActiva(): Promise<Cronograma | null>;

  abstract existeBaseConfigurado(): Promise<boolean>;

  abstract buscarPorId(id: string): Promise<Cronograma>;

  abstract save(cronograma: Cronograma): Promise<void>;

  abstract obtenerCronogramas(): Promise<Cronograma[]>;
  /**
   * Rango de la plantilla de cada cronograma (`YYYY-MM-DD`): de la primera a
   * la última unidad. Los cronogramas sin unidades no aparecen en el mapa.
   */
  abstract obtenerRangosPlantilla(
    idsCronograma: readonly string[],
  ): Promise<ReadonlyMap<string, RangoPlantilla>>;
}

export interface RangoPlantilla {
  inicio: string;
  fin: string;
}
