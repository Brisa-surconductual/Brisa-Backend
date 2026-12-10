import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class ConsultaInformacionTemporalException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible consultar la información temporal en este momento. Intente nuevamente más tarde.',
      'CONSULTA_INFORMACION_TEMPORAL',
      cause,
    );
  }
}
