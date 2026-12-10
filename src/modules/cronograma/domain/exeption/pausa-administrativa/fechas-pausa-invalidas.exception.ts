import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class FechasPausaInvalidasException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'La fecha de finalización de la pausa no puede ser anterior a la fecha de inicio.',
      'FECHAS_PAUSA_INVALIDAS',
    );
  }
}
