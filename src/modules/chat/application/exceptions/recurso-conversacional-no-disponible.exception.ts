import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class RecursoConversacionalNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE' as const;

  constructor(cause?: unknown) {
    super(
      'Recurso Conversacional No Disponible Exception',
      'RECURSO_NO_DISPONIBLE',
      cause,
    );
  }
}
