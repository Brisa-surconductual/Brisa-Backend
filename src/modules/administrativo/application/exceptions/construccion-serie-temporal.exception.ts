import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

/** La evolución temporal no pudo construirse con el agregado recibido (RF-141). */
export class ConstruccionSerieTemporalException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible construir la evolución temporal de indicadores en este momento. Intente nuevamente más tarde.',
      'ERROR_CONSTRUCCION_SERIE_TEMPORAL',
      cause,
    );
  }
}
