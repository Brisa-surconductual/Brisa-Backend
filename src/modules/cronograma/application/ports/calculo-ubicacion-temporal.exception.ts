import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class CalculoUbicacionTemporalException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible calcular la ubicación temporal del usuario en este momento. Intente nuevamente más tarde.',
      'CALCULO_UBICACION_TEMPORAL',
      cause,
    );
  }
}
