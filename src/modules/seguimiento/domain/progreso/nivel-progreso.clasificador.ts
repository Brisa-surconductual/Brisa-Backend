/** RF-70: nivel de progreso a partir del puntaje de RF-69. */
export const VERSION_NIVEL_PROGRESO = 'RF-70_v1.3';

export const NIVELES_CLASIFICABLES = [
  'INICIAL',
  'EN_AVANCE',
  'AVANZADO',
  'CONSOLIDADO',
] as const;
export type NivelClasificable = (typeof NIVELES_CLASIFICABLES)[number];
export type NivelProgreso = NivelClasificable | 'NO_CLASIFICABLE';

export interface RangoNivel {
  nivel: NivelClasificable;
  min: number;
  max: number;
}

/** CONSOLIDADO es un nombre provisional (RF-70, psicología 2026-12-01). */
export const RANGOS_PROGRESO_POR_DEFECTO: readonly RangoNivel[] = Object.freeze(
  [
    { nivel: 'INICIAL', min: 0, max: 25 },
    { nivel: 'EN_AVANCE', min: 25, max: 50 },
    { nivel: 'AVANZADO', min: 50, max: 75 },
    { nivel: 'CONSOLIDADO', min: 75, max: 100 },
  ] as const,
);

export interface ClasificacionNivel {
  nivel: NivelProgreso;
  puntaje: number | null;
  /** Causa del puntaje fuente cuando el nivel es NO_CLASIFICABLE. */
  causa: string | null;
  rangos_aplicados: readonly RangoNivel[];
  /** Los rangos configurados eran inválidos: el llamador deja el log. */
  rangos_por_defecto: boolean;
}

const esNumero = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor);

/**
 * Cuatro niveles exactos, en orden, sin huecos ni solapes y cubriendo
 * [0, 100]. Devuelve los rangos ordenados o `null` si no cumplen.
 */
function rangosOrdenados(rangos: unknown): RangoNivel[] | null {
  if (!Array.isArray(rangos) || rangos.length !== NIVELES_CLASIFICABLES.length)
    return null;
  const ordenados: RangoNivel[] = [];
  for (const nivel of NIVELES_CLASIFICABLES) {
    const rango: unknown = rangos.find(
      (r: unknown) =>
        typeof r === 'object' &&
        r !== null &&
        'nivel' in r &&
        r.nivel === nivel,
    );
    if (
      typeof rango !== 'object' ||
      rango === null ||
      !('min' in rango) ||
      !('max' in rango) ||
      !esNumero(rango.min) ||
      !esNumero(rango.max) ||
      rango.min >= rango.max
    )
      return null;
    ordenados.push({ nivel, min: rango.min, max: rango.max });
  }
  const continuos = ordenados.every(
    (rango, i) => i === 0 || rango.min === ordenados[i - 1].max,
  );
  return continuos && ordenados[0].min === 0 && ordenados[3].max === 100
    ? ordenados
    : null;
}

export function NivelProgresoClasificador(
  puntaje: number | null,
  causaPuntaje: string | null,
  rangosConfigurados: unknown,
): ClasificacionNivel {
  const validos = rangosOrdenados(rangosConfigurados);
  const rangos = validos ?? RANGOS_PROGRESO_POR_DEFECTO;
  const base = {
    rangos_aplicados: rangos,
    rangos_por_defecto: validos === null,
  };
  if (puntaje === null) {
    return {
      ...base,
      nivel: 'NO_CLASIFICABLE',
      puntaje: null,
      causa: causaPuntaje,
    };
  }
  // El último rango incluye su límite superior (100); los demás lo excluyen.
  const ultimo = rangos.length - 1;
  const encontrado = rangos.find(
    (rango, i) =>
      puntaje >= rango.min &&
      (i === ultimo ? puntaje <= rango.max : puntaje < rango.max),
  );
  if (!encontrado) {
    throw new RangeError('El puntaje de progreso debe estar entre 0 y 100.');
  }
  return { ...base, nivel: encontrado.nivel, puntaje, causa: null };
}

/** Puntaje desde el que empieza CONSOLIDADO (LOG-05); 75 por defecto. */
export function umbralEntradaConsolidado(rangosConfigurados: unknown): number {
  const rangos = rangosOrdenados(rangosConfigurados);
  return (rangos ?? RANGOS_PROGRESO_POR_DEFECTO)[3].min;
}
