import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class ContenidoNodoNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'El contenido del nodo no está disponible.',
      'CONTENIDO_NO_DISPONIBLE',
      cause,
    );
  }
}
