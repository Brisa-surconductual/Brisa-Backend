import { createHash, createHmac } from 'node:crypto';
import { isIP } from 'node:net';

export function normalizarIpAutenticacion(ip: string): string {
  const valor = ip.trim().toLowerCase().split('%')[0];
  if (isIP(valor) === 4) return valor;
  if (isIP(valor) !== 6) return 'desconocida';
  const canonica = new URL(`http://[${valor}]`).hostname.slice(1, -1);
  const mapeada = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(canonica);
  if (!mapeada) return canonica;
  const alto = parseInt(mapeada[1], 16);
  const bajo = parseInt(mapeada[2], 16);
  return [alto >> 8, alto & 255, bajo >> 8, bajo & 255].join('.');
}

/** Espacios de claves independientes para correo e IP. */
export function claveIntentosAutenticacion(
  tipo: 'CORREO' | 'IP',
  valor: string,
): string {
  const entrada = `brisa:rf02:${tipo}:${tipo === 'CORREO' ? valor.trim().toLowerCase() : normalizarIpAutenticacion(valor)}`;
  const secreto = process.env.AUTH_ATTEMPTS_HASH_SECRET;
  return (secreto ? createHmac('sha256', secreto) : createHash('sha256'))
    .update(entrada)
    .digest('hex');
}
