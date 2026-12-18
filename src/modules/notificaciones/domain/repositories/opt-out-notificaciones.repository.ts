/**
 * Consulta de solo lectura que usan la compuerta de envío y el registro del
 * historial (RF-96); no conoce cómo se guarda ni se cambia la preferencia.
 */
export abstract class OptOutNotificacionesRepository {
  /** De los usuarios dados, los que tienen las notificaciones desactivadas. */
  abstract desactivadas(idsUsuario: string[]): Promise<Set<string>>;
}
