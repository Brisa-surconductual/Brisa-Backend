import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

export class ConsultaPausasAdministrativasException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible consultar las pausas administrativas en este momento. Intente nuevamente más tarde.',
      'CONSULTA_PAUSAS_ADMINISTRATIVAS',
      cause,
    );
  }
}
