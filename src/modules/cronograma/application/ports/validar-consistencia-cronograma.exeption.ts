import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class ValidacionConsistenciaCronogramaException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible validar la consistencia del cronograma.',
      'VALIDACION_CONSISTENCIA_CRONOGRAMA',
      cause,
    );
  }
}
