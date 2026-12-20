/** Días (UTC-5, `YYYY-MM-DD`) en que el usuario usó la aplicación. */
export abstract class InteraccionesUsuarioPort {
  /**
   * Días con sesión de chat (incluida SOS), entrada del diario o interacción de
   * M-06, hasta `hasta` inclusive. Sin duplicados.
   */
  abstract diasConInteraccion(
    idUsuario: string,
    hasta: string,
  ): Promise<string[]>;

  /** Las mismas interacciones con su hora, hasta `hasta` inclusive. */
  abstract instantesConInteraccion(
    idUsuario: string,
    hasta: Date,
  ): Promise<Date[]>;
}

/** Interacciones de M-06 (RF-116). Mientras M-06 no exista, no aporta días. */
export abstract class InteraccionesGamificacionPort {
  abstract diasConInteraccion(
    idUsuario: string,
    hasta: string,
  ): Promise<string[]>;

  abstract instantesConInteraccion(
    idUsuario: string,
    hasta: Date,
  ): Promise<Date[]>;
}
