import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';
import type { DashboardPrincipal } from '../../domain/results/dashboard-principal';

/** Ninguna fuente del panel respondió; se devuelve el panel degradado (RF-140). */
export class FuentesDashboardNoDisponiblesException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE' as const;

  constructor(dashboard: DashboardPrincipal) {
    super(
      'Fuentes Dashboard No Disponibles Exception',
      'FUENTES_DASHBOARD_NO_DISPONIBLES',
      undefined,
      dashboard,
    );
  }
}
