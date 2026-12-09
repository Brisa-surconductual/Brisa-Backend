import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';

/** Fallo técnico al generar el panel principal (RF-140). */
export class ConsultaDashboardException extends ExcepcionInfraestructura {
  readonly tipo = 'FALLO_INTERNO' as const;

  constructor(cause?: unknown) {
    super(
      'No fue posible generar el panel principal en este momento. Intente nuevamente más tarde.',
      'ERROR_CONSULTA_DASHBOARD',
      cause,
    );
  }
}
