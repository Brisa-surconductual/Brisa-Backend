import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class AnulacionPausaAdministrativaException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible anular la pausa administrativa en este momento. Intente nuevamente más tarde.',
      'ANULACION_PAUSA_ADMINISTRATIVA',
      cause,
    );
  }
}
