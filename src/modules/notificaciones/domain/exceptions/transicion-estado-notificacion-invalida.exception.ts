import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class TransicionEstadoNotificacionInvalidaException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO';

  constructor(desde: string, hacia: string, cause?: unknown) {
    super(
      `Una notificación ${desde} no puede pasar a ${hacia}.`,
      'HISTORIAL_TRANSICION_INVALIDA',
      undefined,
      cause === undefined ? undefined : { cause },
    );
  }
}
