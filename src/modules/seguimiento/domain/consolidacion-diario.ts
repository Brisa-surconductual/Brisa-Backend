export interface PendienteDiario {
  id_entrada: string;
  id_usuario: string;
  intentos: number;
}

export type MotivoOmisionDiario =
  'YA_CONSOLIDADA' | 'SIN_CONSENTIMIENTO' | 'ENTRADA_NO_DISPONIBLE';

export interface ResultadoConsolidacionDiario {
  id_registro: string;
  id_entrada: string;
  id_usuario: string;
  resultado: 'EXITOSA' | 'OMITIDA' | 'FALLIDA';
  motivo?: MotivoOmisionDiario;
  timestamp: string;
}

export const INTENTOS_DIARIO = 3;

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;

/** Espera creciente en los tres intentos; después, un barrido diario (RF-75). */
export function proximoIntentoDiario(intentos: number, ahora: Date): Date {
  const espera =
    intentos < INTENTOS_DIARIO ? 2 ** (intentos - 1) * MINUTO : DIA;
  return new Date(ahora.getTime() + espera);
}
