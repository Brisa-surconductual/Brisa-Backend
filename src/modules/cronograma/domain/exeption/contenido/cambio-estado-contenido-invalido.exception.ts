import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class CambioEstadoContenidoInvalidoException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'El cambio de estado no es válido según las reglas del sistema.',
      'CAMBIO_ESTADO_CONTENIDO_INVALIDO',
    );
  }
}
