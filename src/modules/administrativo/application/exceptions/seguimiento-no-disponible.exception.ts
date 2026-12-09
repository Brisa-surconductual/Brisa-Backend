import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

/** El módulo de seguimiento (M05) no respondió la serie temporal (RF-141). */
export class SeguimientoNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE' as const;

  constructor(cause?: unknown) {
    super(
      'El módulo de seguimiento no está disponible en este momento. No es posible construir la evolución temporal de indicadores. Intente nuevamente más tarde.',
      'SEGUIMIENTO_NO_DISPONIBLE',
      cause,
    );
  }
}
