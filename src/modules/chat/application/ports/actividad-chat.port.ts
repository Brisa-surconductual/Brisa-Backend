/** Lectura de actividad de M-03, incluso si la sesión todavía no se consolidó. */
export abstract class ActividadChatPort {
  abstract ultimaInteraccion(
    idUsuario: string,
    hasta: Date,
  ): Promise<Date | null>;
}
