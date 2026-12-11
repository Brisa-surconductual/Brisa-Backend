/**
 * El servidor hace una petición HTTP al endpoint que envía el cliente. Para
 * evitar que apunte a direcciones internas (SSRF) solo se aceptan los
 * servicios push de los navegadores.
 */
const SUFIJOS_PERMITIDOS = [
  'fcm.googleapis.com', // Chrome, Edge, Opera, Brave (Android y escritorio)
  'push.services.mozilla.com', // Firefox
  'notify.windows.com', // Edge heredado / Windows
  'push.apple.com', // Safari e iOS (web.push.apple.com)
];

export const LONGITUD_MAXIMA_ENDPOINT = 2048;

export function esEndpointPushPermitido(valor: string): boolean {
  if (valor.length > LONGITUD_MAXIMA_ENDPOINT) return false;
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  if (url.port && url.port !== '443') return false;
  const host = url.hostname.toLowerCase();
  return SUFIJOS_PERMITIDOS.some(
    (sufijo) => host === sufijo || host.endsWith(`.${sufijo}`),
  );
}
