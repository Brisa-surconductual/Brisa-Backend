import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class PersistenciaParametrosSeguimientoError extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause: unknown) {
    super(
      'Falló la persistencia de parámetros de seguimiento.',
      'ERROR_PERSISTENCIA_PARAMETROS',
      cause,
    );
  }
}
