import type { TotalesNotificaciones } from '../../domain/policies/totales-notificaciones.policy';

/** Días en hora de Colombia (YYYY-MM-DD); ambos se incluyen. */
export interface PeriodoTotales {
  fecha_inicio: string;
  fecha_fin: string;
}

/** Lectura de M07 para otros módulos: solo conteos del historial (RF-165). */
export abstract class TotalesNotificacionesPort {
  abstract consultar(periodo: PeriodoTotales): Promise<TotalesNotificaciones>;
}
