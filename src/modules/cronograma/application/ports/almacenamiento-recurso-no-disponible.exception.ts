import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class AlmacenamientoRecursoNoDisponibleException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE' as const;

  constructor(cause?: unknown) {
    super(
      'El almacenamiento de recursos no está disponible temporalmente.',
      'ALMACENAMIENTO_RECURSO_NO_DISPONIBLE',
      cause,
    );
  }
}
