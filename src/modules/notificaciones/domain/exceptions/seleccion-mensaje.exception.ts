import {
  ExcepcionDominio,
  ExcepcionInfraestructura,
} from '../../../../shared/domain/exceptions';

export class SeleccionMensajeInvalidaException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA';

  constructor() {
    super(
      'Los datos de selección de mensaje son inválidos.',
      'SELECCION_MENSAJE_INVALIDA',
    );
  }
}

export class BancoMensajesNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE';

  constructor(cause: unknown) {
    super(
      'El banco de mensajes no está disponible temporalmente.',
      'BANCO_MENSAJES_NO_DISPONIBLE',
      cause,
    );
  }
}
