/** RF-72: evaluación del catálogo de logros conductuales (LOG-01 a LOG-06). */
export const VERSION_LOGROS = 'RF-72_v1.3';

/**
 * `EVENTO`: tras una sesión de chat o una entrada del diario.
 * `CIERRE`: al cerrar la unidad temporal, con valores definitivos.
 */
export type MomentoLogro = 'EVENTO' | 'CIERRE';

export type CodigoLogro =
  'LOG-01' | 'LOG-02' | 'LOG-03' | 'LOG-04' | 'LOG-05' | 'LOG-06';

export interface ContextoLogros {
  momento: MomentoLogro;
  /** La unidad que se cierra no tuvo interacciones. */
  sinParticipacion: boolean;
  racha_activa: number | null;
  frecuencia_unidad: number | null;
  linea_base: number | null;
  adherencia_sesiones: number | null;
  dias_con_entrada: number | null;
  puntaje: number | null;
  /** Límite inferior de CONSOLIDADO (RF-79); 75 por defecto. */
  umbral_puntaje: number;
  episodios_unidad: number | null;
  episodios_anterior: number | null;
}

export interface LogroCumplido {
  codigo_logro: CodigoLogro;
  indicador_base: string;
  valor_alcanzado: number;
}

interface Regla {
  codigo: CodigoLogro;
  indicador: string;
  /** Logros cuyo valor puede perderse con la unidad abierta solo se evalúan al cierre. */
  momentos: readonly MomentoLogro[];
  /** Devuelve el valor alcanzado, o `null` si no se cumple o faltan datos. */
  evaluar(c: ContextoLogros): number | null;
}

const AMBOS: readonly MomentoLogro[] = ['EVENTO', 'CIERRE'];
const SOLO_CIERRE: readonly MomentoLogro[] = ['CIERRE'];

const cuando = (cumple: boolean, valor: number | null): number | null =>
  cumple ? valor : null;

const REGLAS: readonly Regla[] = [
  {
    codigo: 'LOG-01',
    indicador: 'RACHA',
    momentos: AMBOS,
    evaluar: (c) =>
      cuando(c.racha_activa !== null && c.racha_activa >= 7, c.racha_activa),
  },
  {
    codigo: 'LOG-02',
    indicador: 'FRECUENCIA_CONSUMO',
    momentos: SOLO_CIERRE,
    evaluar: (c) =>
      cuando(
        c.frecuencia_unidad !== null &&
          c.linea_base !== null &&
          c.frecuencia_unidad < c.linea_base,
        c.frecuencia_unidad,
      ),
  },
  {
    codigo: 'LOG-03',
    indicador: 'ADHERENCIA_SESIONES',
    momentos: SOLO_CIERRE,
    evaluar: (c) =>
      cuando(
        c.adherencia_sesiones !== null && c.adherencia_sesiones >= 80,
        c.adherencia_sesiones,
      ),
  },
  {
    codigo: 'LOG-04',
    indicador: 'USO_DIARIO',
    momentos: AMBOS,
    evaluar: (c) =>
      cuando(
        c.dias_con_entrada !== null && c.dias_con_entrada >= 3,
        c.dias_con_entrada,
      ),
  },
  {
    codigo: 'LOG-05',
    indicador: 'PUNTAJE_PROGRESO',
    momentos: SOLO_CIERRE,
    evaluar: (c) =>
      cuando(c.puntaje !== null && c.puntaje >= c.umbral_puntaje, c.puntaje),
  },
  {
    codigo: 'LOG-06',
    indicador: 'EPISODIOS_CRAVING',
    momentos: SOLO_CIERRE,
    evaluar: (c) =>
      cuando(
        c.episodios_unidad !== null &&
          c.episodios_anterior !== null &&
          c.episodios_anterior >= 1 &&
          c.episodios_unidad < c.episodios_anterior,
        c.episodios_unidad,
      ),
  },
];

/** Devuelve los logros cuya condición se cumple; los datos faltantes se omiten. */
export function LogrosEvaluador(contexto: ContextoLogros): LogroCumplido[] {
  // Sin participación el cierre no otorga logros: p. ej. 0 episodios < 3
  // cumpliría LOG-06 solo por no haber usado la aplicación.
  if (contexto.momento === 'CIERRE' && contexto.sinParticipacion) return [];
  return REGLAS.filter((regla) => regla.momentos.includes(contexto.momento))
    .map((regla) => ({ regla, valor: regla.evaluar(contexto) }))
    .filter(
      (resultado): resultado is { regla: Regla; valor: number } =>
        resultado.valor !== null,
    )
    .map(({ regla, valor }) => ({
      codigo_logro: regla.codigo,
      indicador_base: regla.indicador,
      valor_alcanzado: valor,
    }));
}
