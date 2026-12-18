import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/** La notificación a registrar incumple una regla del historial. */
export class HistorialDatosInvalidosException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA';

  constructor(motivo: string, cause?: unknown) {
    super(
      motivo,
      'HISTORIAL_DATOS_INVALIDOS',
      undefined,
      cause === undefined ? undefined : { cause },
    );
  }
}
