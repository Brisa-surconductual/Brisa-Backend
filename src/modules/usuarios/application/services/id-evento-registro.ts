import { createHash } from 'node:crypto';

// UUID v5 con el namespace URL y un nombre específico del evento.
const NAMESPACE_URL = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');

export function idEventoRegistro(idUsuario: string): string {
  const bytes = createHash('sha1')
    .update(NAMESPACE_URL)
    .update(`brisa:registro-completado:${idUsuario.toLowerCase()}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}
