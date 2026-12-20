export const INDICADORES_HISTORICO = [
  'CONSUMO',
  'ADHERENCIA',
  'ESTADO_EMOCIONAL',
  'CRAVING',
  'PROGRESO',
] as const;
export type IndicadorHistorico = (typeof INDICADORES_HISTORICO)[number];

export const MENSAJE_SIN_HISTORICO =
  'Aún no hay métricas históricas disponibles.';
export const MENSAJE_UNIDAD_EN_CURSO =
  'Esta unidad está en proceso. Los valores definitivos estarán disponibles cuando termine.';
export const MENSAJE_CIERRE_PENDIENTE =
  'Esta unidad ya terminó y su cierre está pendiente. Los valores definitivos estarán disponibles pronto.';

export interface EstadoEnDistribucion {
  codigo: string;
  etiqueta: string;
  porcentaje: number;
}

/**
 * RF-71: lo persistido de una unidad temporal. Sin texto del diario ni del
 * chat. Las unidades abiertas (sin cierre) solo tienen valores provisionales.
 */
export interface UnidadHistorica {
  id_unidad_temporal: string;
  orden_unidad: number;
  nombre_unidad: string;
  /** YYYY-MM-DD efectivo del participante. */
  inicio: string;
  fin: string;
  cerrada: boolean;
  /** `false` si es de un cronograma que el participante ya no tiene. */
  cronograma_vigente: boolean;
  puntaje: number | null;
  causa_puntaje: string | null;
  nivel: string | null;
  sin_participacion: boolean;
  tendencia: string | null;
  adherencia: number | null;
  causa_adherencia: string | null;
  frecuencia: number | null;
  causa_frecuencia: string | null;
  craving: number | null;
  causa_craving: string | null;
  racha_al_cierre: number | null;
  distribucion: EstadoEnDistribucion[];
  estados_predominantes: string[];
  causa_emocional: string | null;
  alertas: { id_alerta: string; tipo_alerta: string; fecha: string }[];
}

interface Lectura {
  valor: number | null;
  tieneDato: boolean;
  causa: string | null;
  extras: Record<string, unknown>;
}

function numero(
  valor: number | null,
  causa: string | null,
  extras: Record<string, unknown> = {},
): Lectura {
  return { valor, tieneDato: valor !== null, causa, extras };
}

function emocional(u: UnidadHistorica): Lectura {
  return {
    valor: null,
    tieneDato: u.estados_predominantes.length > 0,
    causa: u.causa_emocional,
    extras: {
      estados_predominantes: u.estados_predominantes.map((codigo) => ({
        codigo,
        etiqueta:
          u.distribucion.find((d) => d.codigo === codigo)?.etiqueta ?? codigo,
      })),
      distribucion: u.distribucion,
    },
  };
}

const LECTORES: Record<IndicadorHistorico, (u: UnidadHistorica) => Lectura> = {
  ADHERENCIA: (u) => numero(u.adherencia, u.causa_adherencia),
  CONSUMO: (u) =>
    numero(u.frecuencia, u.causa_frecuencia, {
      tendencia: u.tendencia ?? 'NO_CALCULADA',
    }),
  CRAVING: (u) => numero(u.craving, u.causa_craving),
  PROGRESO: (u) =>
    numero(u.puntaje, u.causa_puntaje, {
      // Sin participación no se presenta como INICIAL (RF-70).
      nivel:
        u.sin_participacion || u.nivel === 'NO_CLASIFICABLE' ? null : u.nivel,
      sin_participacion: u.sin_participacion,
    }),
  ESTADO_EMOCIONAL: emocional,
};

function causaSinDato(
  indicador: IndicadorHistorico,
  u: UnidadHistorica,
  lectura: Lectura,
  pendiente: boolean,
): string {
  if (!u.cerrada) {
    if (pendiente) return 'CIERRE_PENDIENTE';
    // El puntaje solo se calcula al cierre.
    if (indicador === 'PROGRESO') return 'UNIDAD_EN_CURSO';
  }
  return lectura.causa ?? 'DATOS_INSUFICIENTES';
}

/**
 * RF-76: evolución por unidad de un indicador, sin recalcular. `terminadas`
 * son las unidades cuyo instante de fin ya pasó y `ultimas` recorta a las N
 * más recientes.
 */
export function construirHistorico(
  indicador: IndicadorHistorico,
  filas: readonly UnidadHistorica[],
  terminadas: ReadonlySet<string>,
  ultimas?: number,
) {
  // El orden de unidad reinicia en cada cronograma: las de uno anterior van
  // primero, por fecha; las del vigente siguen su orden.
  const leidas = [...filas]
    .sort(
      (a, b) =>
        Number(a.cronograma_vigente) - Number(b.cronograma_vigente) ||
        (a.cronograma_vigente ? 0 : a.inicio.localeCompare(b.inicio)) ||
        a.orden_unidad - b.orden_unidad ||
        a.inicio.localeCompare(b.inicio),
    )
    .map((u) => ({ u, lectura: LECTORES[indicador](u) }));
  // Sin cierres ni datos de la unidad en curso no hay histórico que mostrar.
  const hayHistorico = leidas.some(
    ({ u, lectura }) => u.cerrada || lectura.tieneDato,
  );
  const unidades = (hayHistorico ? leidas : []).map(({ u, lectura }) => {
    const pendiente = !u.cerrada && terminadas.has(u.id_unidad_temporal);
    return {
      id_unidad_temporal: u.id_unidad_temporal,
      orden_unidad: u.orden_unidad,
      nombre_unidad: u.nombre_unidad,
      fecha_inicio_unidad: u.inicio,
      fecha_fin_unidad: u.fin,
      valor: lectura.valor,
      tipo_valor: u.cerrada ? 'DEFINITIVO' : 'PROVISIONAL',
      estado: lectura.tieneDato ? 'CALCULADA' : 'NO_CALCULADA',
      causa: lectura.tieneDato
        ? null
        : causaSinDato(indicador, u, lectura, pendiente),
      mensaje: u.cerrada
        ? null
        : pendiente
          ? MENSAJE_CIERRE_PENDIENTE
          : MENSAJE_UNIDAD_EN_CURSO,
      ...lectura.extras,
    };
  });

  return {
    indicador,
    unidades: ultimas === undefined ? unidades : unidades.slice(-ultimas),
    mensaje: unidades.length === 0 ? MENSAJE_SIN_HISTORICO : null,
  };
}
