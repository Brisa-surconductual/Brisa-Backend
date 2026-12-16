/** RF-69: puntaje de progreso general al cierre de una unidad temporal. */
export const VERSION_PUNTAJE_PROGRESO = 'RF-69_v2.1';

export type Dimension = 'consumo' | 'adherencia' | 'emocional';
export type PesosProgreso = Record<Dimension, number>;
export type IndicadorIncluido = 'CONSUMO' | 'ADHERENCIA' | 'EMOCIONAL';
export type TendenciaPuntaje =
  'REDUCCION' | 'ESTABLE' | 'INCREMENTO' | 'NO_CALCULADA';

export const PESOS_PROGRESO_POR_DEFECTO: Readonly<PesosProgreso> =
  Object.freeze({ consumo: 0.4, adherencia: 0.4, emocional: 0.2 });

/** Opción A de psicología (2026-11-30); NO_SEGURO nunca tiene puntaje. */
export const PUNTAJE_EMOCIONAL_POR_DEFECTO: Readonly<Record<string, number>> =
  Object.freeze({
    MOTIVADO: 100,
    NEUTRO: 60,
    IRRITABLE: 40,
    TRISTE: 30,
    ANSIOSO: 20,
  });

const PUNTAJE_POR_TENDENCIA: Readonly<Record<string, number>> = Object.freeze({
  REDUCCION: 100,
  ESTABLE: 50,
  INCREMENTO: 0,
});

const DIMENSIONES: readonly Dimension[] = [
  'consumo',
  'adherencia',
  'emocional',
];
const INDICADOR: Readonly<Record<Dimension, IndicadorIncluido>> = {
  consumo: 'CONSUMO',
  adherencia: 'ADHERENCIA',
  emocional: 'EMOCIONAL',
};

export interface EntradaPuntaje {
  /** `null`: la tendencia de la unidad no existe. */
  tendencia: TendenciaPuntaje | null;
  /** Índice de RF-67 en [0, 100]; `null` si es NO_CALCULADA. */
  adherencia: number | null;
  /** Distribución de RF-61 de la unidad. */
  distribucionEmocional: readonly { categoria: string; n_entradas: number }[];
  pesos: PesosProgreso;
  tablaEmocional: Record<string, number>;
  /** La unidad no tuvo interacciones: se deja constancia, el cálculo no cambia. */
  sinParticipacion: boolean;
}

export interface PuntajeCalculado {
  puntaje: number | null;
  causa: 'INDICADORES_FUENTE_NO_DISPONIBLES' | null;
  valor_consumo: number | null;
  valor_adherencia: number | null;
  valor_emocional: number | null;
  /** Pesos efectivos, ya reescalados sobre las dimensiones incluidas. */
  pesos_utilizados: Partial<PesosProgreso>;
  tabla_puntaje_utilizada: Record<string, number>;
  indicadores_incluidos: IndicadorIncluido[];
  observacion_calculo: string | null;
}

/** Un decimal; el pre-redondeo evita errores de coma flotante en el .x5. */
const aUnDecimal = (valor: number): number =>
  Math.round(Number(valor.toFixed(9)) * 10) / 10;

const pesosValidos = (pesos: PesosProgreso): boolean =>
  DIMENSIONES.every((d) => Number.isFinite(pesos[d]) && pesos[d] >= 0) &&
  DIMENSIONES.reduce((suma, d) => suma + pesos[d], 0) > 0;

const tablaValida = (tabla: Record<string, number>): boolean => {
  const valores = Object.entries(tabla).filter(
    ([codigo]) => codigo !== 'NO_SEGURO',
  );
  return (
    valores.length > 0 &&
    valores.every(([, v]) => Number.isFinite(v) && v >= 0 && v <= 100)
  );
};

function indicadorEmocional(
  distribucion: EntradaPuntaje['distribucionEmocional'],
  tabla: Record<string, number>,
): number | null {
  let suma = 0;
  let total = 0;
  for (const { categoria, n_entradas } of distribucion) {
    const puntaje = tabla[categoria];
    if (categoria === 'NO_SEGURO' || puntaje === undefined || n_entradas <= 0)
      continue;
    suma += puntaje * n_entradas;
    total += n_entradas;
  }
  return total === 0 ? null : aUnDecimal(suma / total);
}

export function PuntajeProgresoCalculador(
  entrada: EntradaPuntaje,
): PuntajeCalculado {
  const observaciones: string[] = [];
  if (entrada.sinParticipacion) observaciones.push('UNIDAD_SIN_PARTICIPACION');

  // FA-5: pesos o tabla sin configurar o inválidos usan los valores por defecto.
  const pesosBase = pesosValidos(entrada.pesos)
    ? entrada.pesos
    : PESOS_PROGRESO_POR_DEFECTO;
  if (pesosBase !== entrada.pesos) observaciones.push('PESOS_POR_DEFECTO');
  const tabla = tablaValida(entrada.tablaEmocional)
    ? entrada.tablaEmocional
    : { ...PUNTAJE_EMOCIONAL_POR_DEFECTO };
  if (tabla !== entrada.tablaEmocional)
    observaciones.push('TABLA_EMOCIONAL_POR_DEFECTO');

  // FA-4: los pesos que no suman 1 se normalizan.
  const sumaPesos = DIMENSIONES.reduce((s, d) => s + pesosBase[d], 0);
  if (Math.abs(sumaPesos - 1) > 1e-9) observaciones.push('PESOS_NORMALIZADOS');

  const tendencia = entrada.tendencia;
  const valores: Record<Dimension, number | null> = {
    consumo:
      tendencia === null ? null : (PUNTAJE_POR_TENDENCIA[tendencia] ?? null),
    adherencia: entrada.adherencia,
    emocional: indicadorEmocional(entrada.distribucionEmocional, tabla),
  };

  const excluidas = DIMENSIONES.filter((d) => valores[d] === null);
  if (valores.emocional === null)
    observaciones.push('DIMENSION_EMOCIONAL_SIN_DATOS');
  const otras = excluidas.filter((d) => d !== 'emocional');
  if (otras.length > 0)
    observaciones.push(
      `Excluidas: ${otras.map((d) => INDICADOR[d]).join(', ')}`,
    );

  const incluidas = DIMENSIONES.filter((d) => valores[d] !== null);
  const resultado = {
    valor_consumo: valores.consumo,
    valor_adherencia: valores.adherencia,
    valor_emocional: valores.emocional,
    tabla_puntaje_utilizada: tabla,
    indicadores_incluidos: incluidas.map((d) => INDICADOR[d]),
    observacion_calculo: observaciones.length ? observaciones.join('. ') : null,
  };
  if (incluidas.length === 0) {
    return {
      ...resultado,
      puntaje: null,
      causa: 'INDICADORES_FUENTE_NO_DISPONIBLES',
      pesos_utilizados: {},
    };
  }

  // Reescalado: los pesos de las dimensiones disponibles vuelven a sumar 1.
  const sumaIncluidas = incluidas.reduce((s, d) => s + pesosBase[d], 0);
  const pesos_utilizados: Partial<PesosProgreso> = {};
  let puntaje = 0;
  for (const d of incluidas) {
    // Una dimensión con peso 0 no aporta; se normaliza igual para registrar el efectivo.
    const peso = Number((pesosBase[d] / sumaIncluidas).toPrecision(12));
    pesos_utilizados[d] = peso;
    puntaje += (valores[d] ?? 0) * peso;
  }
  return {
    ...resultado,
    puntaje: aUnDecimal(puntaje),
    causa: null,
    pesos_utilizados,
  };
}
