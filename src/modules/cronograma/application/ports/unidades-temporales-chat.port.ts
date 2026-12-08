/** Unidad temporal a la que pertenece un flujo del chat. */
export interface UnidadTemporalChat {
  readonly idUnidadTemporal: string;
  /** Días de la unidad, contando el primero y el último. */
  readonly dias: number;
  /** Primera unidad del cronograma: ahí se captura el perfil clínico. */
  readonly esPrimera: boolean;
}

/** Unidad del cronograma de un usuario y cuándo se abre para él. */
export interface UnidadUsuarioChat {
  readonly idUnidadTemporal: string;
  readonly nombre: string;
  readonly orden: number;
  readonly fechaApertura: Date;
}

/**
 * Lo que el chat (M03) necesita del cronograma (M04) para llevar una
 * conversación por unidad temporal. Contrato dentro del monolito.
 */
export abstract class UnidadesTemporalesChatPort {
  abstract buscar(idUnidadTemporal: string): Promise<UnidadTemporalChat | null>;

  /** Contenidos de la unidad con al menos un recurso para el chat. */
  abstract contenidosDelChat(
    idUnidadTemporal: string,
  ): Promise<ReadonlySet<string>>;

  /** Unidades del cronograma del usuario, en orden cronológico. */
  abstract unidadesDelUsuario(idUsuario: string): Promise<UnidadUsuarioChat[]>;

  /**
   * Instante en que se abre un día de la unidad para el usuario (00:00 de
   * Colombia, corrido por sus pausas); null si la unidad no es de su cronograma.
   */
  abstract aperturaDia(
    idUsuario: string,
    idUnidadTemporal: string,
    dia: number,
  ): Promise<Date | null>;
}
