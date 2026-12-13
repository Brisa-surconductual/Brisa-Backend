export const VERSION_TENDENCIA_CONSUMO = 'RF-58_v2.0';

export interface TendenciaConsumo {
  valor: 'REDUCCION' | 'ESTABLE' | 'INCREMENTO' | 'NO_CALCULADA';
  variacion_porcentual: number | null;
  origen_referencia: 'UNIDAD_ANTERIOR' | 'LINEA_BASE' | null;
  causa: 'DATOS_INSUFICIENTES' | 'PERIODO_SIN_REFERENCIA' | null;
}

export function TendenciaConsumoCalculador(
  actual: number | null,
  anterior: number | null,
  primeraUnidad: boolean,
  umbral: number,
): TendenciaConsumo {
  const origen_referencia = primeraUnidad ? 'LINEA_BASE' : 'UNIDAD_ANTERIOR';
  if (actual === null || anterior === null) {
    return {
      valor: 'NO_CALCULADA',
      variacion_porcentual: null,
      origen_referencia,
      causa:
        primeraUnidad && anterior === null
          ? 'PERIODO_SIN_REFERENCIA'
          : 'DATOS_INSUFICIENTES',
    };
  }
  if (anterior === 0) {
    return {
      valor: actual === 0 ? 'ESTABLE' : 'INCREMENTO',
      variacion_porcentual: actual === 0 ? 0 : null,
      origen_referencia,
      causa: null,
    };
  }
  const diferencia = Math.round((actual - anterior) * 100) * 100;
  const referencia = Math.round(anterior * 100);
  const limite = umbral * referencia;
  const valor =
    diferencia <= -limite
      ? 'REDUCCION'
      : diferencia >= limite
        ? 'INCREMENTO'
        : 'ESTABLE';
  return {
    valor,
    variacion_porcentual: Math.round((diferencia / referencia) * 10) / 10,
    origen_referencia,
    causa: null,
  };
}
