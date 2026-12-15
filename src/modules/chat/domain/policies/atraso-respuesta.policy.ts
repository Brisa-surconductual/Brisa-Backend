/** Cuándo se respondió una pregunta respecto de su día y de su unidad. */
export enum AtrasoRespuesta {
  A_TIEMPO = 'A_TIEMPO',
  /** Después de su día, con la unidad todavía abierta. */
  ATRASADA_EN_UNIDAD = 'ATRASADA_EN_UNIDAD',
  /** Con la unidad de la pregunta ya terminada. */
  UNIDAD_TERMINADA = 'UNIDAD_TERMINADA',
}

/**
 * @param capturada Momento en que el participante respondió (también sin red).
 * @param finDiaPregunta Instante en que termina el día de la pregunta.
 * @param finUnidad Instante en que termina la unidad de la pregunta.
 */
export function clasificarAtraso(
  capturada: Date,
  finDiaPregunta: Date,
  finUnidad: Date,
): AtrasoRespuesta {
  if (capturada >= finUnidad) return AtrasoRespuesta.UNIDAD_TERMINADA;
  if (capturada >= finDiaPregunta) return AtrasoRespuesta.ATRASADA_EN_UNIDAD;
  return AtrasoRespuesta.A_TIEMPO;
}
