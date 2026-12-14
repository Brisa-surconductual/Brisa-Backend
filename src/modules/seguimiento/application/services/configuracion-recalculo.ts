/**
 * RF-56 / RF-79: parámetros técnicos del motor, fuera de los parámetros
 * administrativos. Variables: SEGUIMIENTO_RECALCULO_{VENTANA,TIMEOUT,COLGADO}_MS
 * y SEGUIMIENTO_RECALCULO_MAX_INTENTOS.
 */
export interface ConfiguracionRecalculo {
  ventanaMs: number;
  timeoutMs: number;
  colgadoMs: number;
  maxIntentos: number;
}

function entero(nombre: string, porDefecto: number): number {
  const valor = Number(process.env[nombre]);
  return Number.isInteger(valor) && valor > 0 ? valor : porDefecto;
}

export function configuracionRecalculo(): ConfiguracionRecalculo {
  return {
    ventanaMs: entero('SEGUIMIENTO_RECALCULO_VENTANA_MS', 2_000),
    timeoutMs: entero('SEGUIMIENTO_RECALCULO_TIMEOUT_MS', 5_000),
    colgadoMs: entero('SEGUIMIENTO_RECALCULO_COLGADO_MS', 60_000),
    maxIntentos: entero('SEGUIMIENTO_RECALCULO_MAX_INTENTOS', 5),
  };
}
