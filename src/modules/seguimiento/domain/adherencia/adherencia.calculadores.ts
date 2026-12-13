export const VERSION_SESIONES = 'RF-65_v1.1';
export const VERSION_DIARIO = 'RF-66_v2.0';
export const VERSION_ADHERENCIA = 'RF-67_v2.1';

export const COMPONENTES = [
  'chat',
  'diario',
  'gamificacion',
  'notificaciones',
] as const;
type Componente = (typeof COMPONENTES)[number];
export type PesosAdherencia = Record<Componente, number>;
export type ReferenciaDiario = 'OPTIMO' | 'MINIMO';

export const PESOS_ADHERENCIA_POR_DEFECTO: Readonly<PesosAdherencia> = {
  chat: 0.5,
  diario: 0.3,
  gamificacion: 0.1,
  notificaciones: 0.1,
};

export type CausaComponente =
  | 'SIN_SESIONES_PROGRAMADAS'
  | 'FUENTE_NO_DISPONIBLE'
  | 'MODULO_DESACTIVADO'
  | 'SIN_CAPITULO_ASIGNADO'
  | 'OPT_OUT'
  | 'SIN_NOTIFICACIONES_ENTREGADAS';

export type ValorComponente =
  { valor: number; causa?: never } | { valor: null; causa: CausaComponente };
export type ComponentesAdherencia = Record<Componente, ValorComponente>;

export interface MetricaDiarioAdherencia {
  id_unidad_temporal: string;
  frecuencia_uso_semanal: number;
  porcentaje_cumplimiento_minimo: number;
  porcentaje_cumplimiento_optimo: number;
  marca_temporal_calculo: string;
}

function porcentaje(valor: number): number {
  return Math.round(Math.min(100, Math.max(0, valor)) * 10) / 10;
}

export function AdherenciaSesionesCalculador(
  programadas: number,
  totalCompletadas: number,
) {
  const completadas = Math.max(0, totalCompletadas);
  const componente: ValorComponente =
    programadas === 0
      ? { valor: null, causa: 'SIN_SESIONES_PROGRAMADAS' }
      : { valor: porcentaje((completadas / programadas) * 100) };
  return {
    programadas,
    completadas,
    advertencia_inconsistencia:
      totalCompletadas < 0 || completadas > programadas,
    componente,
  };
}

export function UsoDiarioCalculador(
  metrica: MetricaDiarioAdherencia | undefined,
  referencia: ReferenciaDiario,
) {
  const valor =
    referencia === 'MINIMO'
      ? metrica?.porcentaje_cumplimiento_minimo
      : metrica?.porcentaje_cumplimiento_optimo;
  return {
    frecuencia_uso: metrica?.frecuencia_uso_semanal ?? 0,
    componente: { valor: porcentaje(valor ?? 0) },
    marca_temporal_fuente: metrica?.marca_temporal_calculo ?? null,
    referencia_utilizada: referencia,
  };
}

export function AdherenciaGlobalCalculador(
  componentes: ComponentesAdherencia,
  pesos: Readonly<PesosAdherencia>,
) {
  const valores = COMPONENTES.map((nombre) => pesos[nombre]);
  const suma = valores.reduce((total, peso) => total + peso, 0);
  if (!Number.isFinite(suma) || valores.some((p) => p <= 0)) {
    throw new RangeError(
      'Los pesos de adherencia deben ser positivos y finitos.',
    );
  }
  const pesosNormalizados = Math.abs(suma - 1) > 1e-9;
  const excluidos = COMPONENTES.filter((c) => componentes[c].valor === null);
  const observaciones = excluidos.map((c) => `${c} (${componentes[c].causa})`);
  const observacion_calculo =
    [
      ...(observaciones.length
        ? [`Excluidos: ${observaciones.join(', ')}`]
        : []),
      ...(pesosNormalizados ? ['Pesos configurados normalizados'] : []),
    ].join('. ') || null;
  const pesos_efectivos: Partial<PesosAdherencia> = {};
  const base = { pesos_efectivos, observacion_calculo, pesosNormalizados };
  if (componentes.chat.valor === null && componentes.diario.valor === null) {
    return {
      ...base,
      indice_adherencia_global: null,
      causa: 'INDICADORES_FUENTE_NO_DISPONIBLES' as const,
    };
  }

  const disponibles = COMPONENTES.filter((c) => componentes[c].valor !== null);
  const totalDisponible = disponibles.reduce(
    (total, c) => total + pesos[c] / suma,
    0,
  );
  let indice = 0;
  for (const c of disponibles) {
    const peso = pesos[c] / suma / totalDisponible;
    pesos_efectivos[c] = Number(peso.toPrecision(12));
    indice += (componentes[c].valor ?? 0) * peso;
  }
  return { ...base, indice_adherencia_global: porcentaje(indice), causa: null };
}
