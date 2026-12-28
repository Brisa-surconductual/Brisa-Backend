import { normalizarTexto } from '../../../../shared/domain/terminos-brisa';
export {
  normalizarTexto,
  detectarTerminos,
} from '../../../../shared/domain/terminos-brisa';
import { BancoMensajesError } from '../mensajes.types';

const LONGITUD_MAXIMA_TERMINO = 60;

export function prepararTerminos(valor: string[]): string[] {
  const unicos = new Map<string, string>();
  for (const bruto of valor) {
    const termino = bruto.trim().replace(/\s+/g, ' ');
    const clave = normalizarTexto(termino);
    if (clave && !unicos.has(clave)) unicos.set(clave, termino);
  }
  const terminos = [...unicos.values()];
  if (
    terminos.length === 0 ||
    terminos.some((t) => [...t].length > LONGITUD_MAXIMA_TERMINO)
  )
    throw new BancoMensajesError('LISTA_TERMINOS_INVALIDA');
  return terminos;
}
