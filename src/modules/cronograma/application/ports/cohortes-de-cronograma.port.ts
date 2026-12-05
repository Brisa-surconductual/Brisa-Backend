/** Cohorte vigente a la que pertenece un cronograma (HU cronograma por cohorte). */
export interface CohorteDelCronograma {
  idCohorte: string;
  nombreCohorte: string;
}

/**
 * Lectura de la asignación cronograma → cohorte que mantiene M-8. Un
 * cronograma pertenece a lo sumo a una cohorte vigente.
 */
export abstract class CohortesDeCronogramaPort {
  /** Cohorte de cada cronograma pedido; los libres no aparecen en el mapa. */
  abstract obtenerPorCronogramas(
    idsCronograma: readonly string[],
  ): Promise<ReadonlyMap<string, CohorteDelCronograma>>;
}
