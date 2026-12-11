export interface ParametrosReintentos {
  /** Reintentos permitidos después del primer intento. */
  maxReintentos: number;
  retardoBaseSegundos: number;
}

export const PARAMETROS_REINTENTOS_POR_DEFECTO: ParametrosReintentos = {
  maxReintentos: 3,
  retardoBaseSegundos: 30,
};

export type DecisionReintento =
  | { tipo: 'REINTENTAR'; retardoSegundos: number }
  | { tipo: 'MAX_REINTENTOS' }
  | { tipo: 'TTL_INSUFICIENTE' };

/**
 * RF-94: retroceso exponencial (30 s, 60 s, 120 s con los valores por
 * defecto) que nunca supera el tiempo de vida restante del mensaje.
 *
 * @param intentosRealizados intentos ya ejecutados (el primero cuenta).
 */
export function decidirReintento(
  intentosRealizados: number,
  segundosRestantes: number,
  { maxReintentos, retardoBaseSegundos }: ParametrosReintentos,
): DecisionReintento {
  const reintentosHechos = Math.max(intentosRealizados - 1, 0);
  if (reintentosHechos >= maxReintentos) return { tipo: 'MAX_REINTENTOS' };

  const retardoSegundos = retardoBaseSegundos * 2 ** reintentosHechos;
  if (retardoSegundos >= segundosRestantes) return { tipo: 'TTL_INSUFICIENTE' };

  return { tipo: 'REINTENTAR', retardoSegundos };
}
