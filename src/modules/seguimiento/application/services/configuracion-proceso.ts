/**
 * RF-75: parámetros técnicos del proceso diario. Variables:
 * SEGUIMIENTO_PROCESO_{LOTE,COLGADO_MS,ESPERA_MS}.
 */
export interface ConfiguracionProceso {
  lote: number;
  colgadoMs: number;
  /** Espera máxima por los cálculos de un lote. */
  esperaMs: number;
}

function entero(nombre: string, porDefecto: number): number {
  const valor = Number(process.env[nombre]);
  return Number.isInteger(valor) && valor > 0 ? valor : porDefecto;
}

export function configuracionProceso(): ConfiguracionProceso {
  return {
    lote: entero('SEGUIMIENTO_PROCESO_LOTE', 50),
    colgadoMs: entero('SEGUIMIENTO_PROCESO_COLGADO_MS', 600_000),
    esperaMs: entero('SEGUIMIENTO_PROCESO_ESPERA_MS', 60_000),
  };
}
