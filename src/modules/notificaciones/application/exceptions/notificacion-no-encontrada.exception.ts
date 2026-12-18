import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** No existe, o no es del usuario: el mensaje no distingue ambos casos. */
export class NotificacionNoEncontradaException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO';

  constructor() {
    super('La notificación no existe.', 'HISTORIAL_NOTIFICACION_NO_ENCONTRADA');
  }
}
