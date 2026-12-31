import {
  ESTADOS_ENTREGA,
  type EstadoEntrega,
} from '../enums/estado-entrega.enum';
import type { TipoNotificacion } from '../enums/tipo-notificacion.enum';

/** Filas del historial con el mismo estado, causa y tipo. */
export interface GrupoHistorial {
  estado: EstadoEntrega;
  causa: string | null;
  tipo: TipoNotificacion;
  cantidad: number;
}

/** Totales de RF-165; no llevan ningún dato de usuarios ni textos. */
export interface TotalesNotificaciones {
  total: number;
  por_estado: Record<EstadoEntrega, number>;
  por_causa: Record<string, number>;
  por_tipo: Partial<Record<TipoNotificacion, number>>;
}

export function totalizarNotificaciones(
  grupos: readonly GrupoHistorial[],
): TotalesNotificaciones {
  const totales: TotalesNotificaciones = {
    total: 0,
    por_estado: Object.fromEntries(
      ESTADOS_ENTREGA.map((estado) => [estado, 0]),
    ) as Record<EstadoEntrega, number>,
    por_causa: {},
    por_tipo: {},
  };
  for (const { estado, causa, tipo, cantidad } of grupos) {
    totales.total += cantidad;
    totales.por_estado[estado] += cantidad;
    totales.por_tipo[tipo] = (totales.por_tipo[tipo] ?? 0) + cantidad;
    // Una entregada puede conservar la causa por la que antes esperó.
    if (causa && estado !== 'ENTREGADA')
      totales.por_causa[causa] = (totales.por_causa[causa] ?? 0) + cantidad;
  }
  return totales;
}
