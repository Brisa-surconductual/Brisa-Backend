import type { EstadoSos } from '../../../../shared/application/contracts/estado-sos';

export const MAXIMO_BLOQUEO_SOS_MINUTOS = 60;
export const REEVALUAR_SOS_MS = 15_000;

export function maximoBloqueoSos(valor: unknown): number {
  if (
    typeof valor === 'number' &&
    Number.isInteger(valor) &&
    valor >= 1 &&
    valor <= MAXIMO_BLOQUEO_SOS_MINUTOS
  )
    return valor;
  return MAXIMO_BLOQUEO_SOS_MINUTOS;
}

/** RF-161: ante un estado inconsistente se conserva el bloqueo. */
export function bloqueadoPorSos(
  estado: EstadoSos,
  maximoMinutos: number,
  ahora = new Date(),
): boolean {
  if (estado.en_curso === false) return false;
  if (estado.en_curso !== true || estado.iniciada_en === null) return true;
  const inicio = Date.parse(estado.iniciada_en);
  if (!Number.isFinite(inicio)) return true;
  return ahora.getTime() < inicio + maximoBloqueoSos(maximoMinutos) * 60_000;
}

export function proximaRevisionSos(expiraEn: Date, ahora = new Date()): Date {
  return new Date(
    Math.min(ahora.getTime() + REEVALUAR_SOS_MS, expiraEn.getTime()),
  );
}
