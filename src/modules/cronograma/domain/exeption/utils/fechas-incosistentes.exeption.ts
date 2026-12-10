import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class FechasInconsistentesException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'La fecha de inicio debe ser menor que la fecha de fin.',
      'FECHAS_INCONSISTENTES',
    );
  }
}
