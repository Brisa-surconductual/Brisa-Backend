import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class SolicitudActualizacionVaciaException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'Debe proporcionar al menos un campo para actualizar.',
      'SOLICITUD_ACTUALIZACION_VACIA',
    );
  }
}
