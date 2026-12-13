import { BancoMensajesError } from '../mensajes.types';

const LONGITUD_MAXIMA_TERMINO = 60;

/**
 * Minúsculas, sin tildes (la ñ se conserva) y con espacios simples. Ignora
 * caracteres invisibles y variantes de ancho: no pueden esconder un término.
 */
export function normalizarTexto(valor: string): string {
  return valor
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
    .replace(/(?<!n)̃|[̀-̂̄-ͯ]/g, '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Términos de la lista presentes como palabra o frase completa (RF-85). */
export function detectarTerminos(
  contenido: string,
  terminos: string[],
): string[] {
  const texto = normalizarTexto(contenido);
  return terminos.filter((termino) => {
    const buscado = normalizarTexto(termino).replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&',
    );
    return new RegExp(
      `(?<![\\p{L}\\p{N}])${buscado}(?![\\p{L}\\p{N}])`,
      'u',
    ).test(texto);
  });
}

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
