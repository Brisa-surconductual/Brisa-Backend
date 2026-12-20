import {
  EstadoResolucionAlerta,
  type EstadoResolucionAlerta as TipoEstadoResolucion,
} from '../enums/estado-resolucion-alerta.enum';

export type CategoriaAlerta = 'ACTIVA' | 'ATENDIDA' | 'RESUELTA';

/** Estados de M05 que mantienen una alerta vigente. */
const ESTADOS_VIGENTES: ReadonlySet<TipoEstadoResolucion> = new Set([
  EstadoResolucionAlerta.ACTIVA,
  EstadoResolucionAlerta.PENDIENTE,
  EstadoResolucionAlerta.EN_REVISION,
]);

/**
 * RF-142: cada alerta cae en una sola categoría. La atención en M-8 (RF-147)
 * prevalece sobre la resolución en M05; sin estado informado está vigente.
 * null: no se cuenta (p. ej. DESCARTADA sin atención).
 */
export function categoriaAlerta(
  estadoM05: TipoEstadoResolucion | null | undefined,
  atendidaEnM08: boolean,
): CategoriaAlerta | null {
  if (atendidaEnM08) return 'ATENDIDA';
  if (estadoM05 == null || ESTADOS_VIGENTES.has(estadoM05)) return 'ACTIVA';
  return estadoM05 === EstadoResolucionAlerta.RESUELTA ? 'RESUELTA' : null;
}
