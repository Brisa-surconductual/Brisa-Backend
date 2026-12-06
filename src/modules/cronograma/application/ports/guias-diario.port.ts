/**
 * RF-41: guías de escritura del Diario. Son los recursos de texto con destino
 * Diario de los contenidos que el cronograma del usuario ubica en su unidad
 * temporal actual (RF-22), en orden de contenido y de bloque.
 */
export interface GuiaUnidadDiario {
  readonly idRecurso: string;
  readonly texto: string;
}

export interface GuiasUnidadDiario {
  readonly idUnidadTemporal: string;
  readonly nombreUnidad: string | null;
  readonly guias: readonly GuiaUnidadDiario[];
}

export abstract class GuiasDiarioPort {
  /** `null` si el usuario no tiene una unidad temporal activa. */
  abstract guiasUnidadActual(
    idUsuario: string,
    fecha: Date,
  ): Promise<GuiasUnidadDiario | null>;
}
