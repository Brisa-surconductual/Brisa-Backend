import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class ConsultaContenidoVigenteException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible consultar el contenido vigente en este momento. Intente nuevamente más tarde.',
      'CONSULTA_CONTENIDO_VIGENTE',
      cause,
    );
  }
}
