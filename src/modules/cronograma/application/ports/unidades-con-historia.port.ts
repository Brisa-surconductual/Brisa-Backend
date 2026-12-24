/** RF-105: lo que M-06 pregunta a M-04 sobre las unidades con historia. */
export abstract class UnidadesConHistoriaPort {
  /** Hay al menos una unidad marcada con historia, en cualquier cronograma. */
  abstract existeUnidadConHistoria(): Promise<boolean>;

  /** De los cronogramas recibidos, los que están publicados (activos). */
  abstract cronogramasActivos(idsCronograma: string[]): Promise<string[]>;
}
