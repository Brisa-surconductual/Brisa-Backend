import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

/** Fallo técnico de la persistencia de M-06 (modo degradado, RF-118). */
export class GamificacionNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE';

  constructor({ cause }: { cause: unknown }) {
    super(
      'Módulo de gamificación en modo degradado. Se entrega estado provisional. M02 y M03 no afectados.',
      'GAMIFICACION_NO_DISPONIBLE',
      cause,
    );
  }
}
