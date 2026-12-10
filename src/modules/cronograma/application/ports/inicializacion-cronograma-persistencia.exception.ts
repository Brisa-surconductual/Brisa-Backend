import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class InicializacionCronogramaPersistenciaException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible inicializar el cronograma en este momento. Intente nuevamente más tarde.',
      'INICIALIZACION_CRONOGRAMA_PERSISTENCIA',
      cause,
    );
  }
}
