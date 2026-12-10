import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class PublicacionEventoContenidoException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible generar el evento en este momento. Intente nuevamente más tarde.',
      'PUBLICACION_EVENTO_CONTENIDO',
      cause,
    );
  }
}
