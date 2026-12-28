import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import type { EventoNarrativo } from '../../domain/policies/evento-narrativo.policy';

/**
 * RF-119: entrada a la bitácora para los casos de uso de M-06. Llamar después
 * de confirmar el cambio; no espera al almacenamiento.
 *
 * Quien emite debe saber que:
 * - el cambio ya está hecho: conviene capturar el rechazo y no hacer fallar la
 *   petición del usuario;
 * - el perfil se comprueba tras la llamada: si la misma operación lo gradúa o
 *   desactiva, los avances y logros que la acompañan se descartan.
 */
export abstract class RegistroNarrativoPort {
  /**
   * @param solicitante sesión que provocó el cambio; se omite si lo hizo el
   * sistema (tarea programada).
   * @throws si el evento está mal formado o es de otro usuario.
   */
  abstract registrar(
    evento: EventoNarrativo,
    solicitante?: ActorAuditoria,
  ): Promise<void>;
}
