import {
  BancoMensajesError,
  MOMENTOS_ENTREGA,
  type MomentoEntrega,
} from '../mensajes.types';

/** Más texto se corta en la pantalla bloqueada. */
export const LONGITUD_MAXIMA_CONTENIDO = 160;

export function prepararContenido(valor: string): string {
  const contenido = valor.trim();
  if (!contenido) throw new BancoMensajesError('MENSAJE_INCOMPLETO');
  // Texto fijo: sin variables ni marcadores (RF-84). Se cuentan puntos de
  // código, igual que en la pantalla.
  if (
    /[{}]/.test(contenido) ||
    [...contenido].length > LONGITUD_MAXIMA_CONTENIDO
  )
    throw new BancoMensajesError('CONTENIDO_NO_PERMITIDO');
  return contenido;
}

export function prepararMomentos(valor: string[]): MomentoEntrega[] {
  const validos: readonly string[] = MOMENTOS_ENTREGA;
  if (!valor.every((momento) => validos.includes(momento)))
    throw new BancoMensajesError('MOMENTO_INVALIDO');
  return MOMENTOS_ENTREGA.filter((momento) => valor.includes(momento));
}
