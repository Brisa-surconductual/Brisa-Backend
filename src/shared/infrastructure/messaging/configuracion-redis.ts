import type { RedisOptions } from 'bullmq';

export function configuracionRedis(cadena: string): RedisOptions {
  const url = new URL(cadena);
  const db = Number(url.pathname.slice(1) || 0);
  if (
    !['redis:', 'rediss:'].includes(url.protocol) ||
    !url.hostname ||
    !Number.isSafeInteger(db) ||
    db < 0
  ) {
    throw new Error('Se requiere una URL de Redis.');
  }
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: decodeURIComponent(url.username) || undefined,
    password: decodeURIComponent(url.password) || undefined,
    db,
    ...(url.protocol === 'rediss:' && { tls: {} }),
  };
}
