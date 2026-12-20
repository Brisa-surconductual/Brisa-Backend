import { ReglaGamificacionException } from '../exceptions/regla-gamificacion.exception';

/** Devuelve el `codigo` de la regla que rechaza la construcción. */
export function codigoDe(construir: () => unknown): string | undefined {
  try {
    construir();
  } catch (error) {
    if (error instanceof ReglaGamificacionException) return error.codigo;
    throw error;
  }
  return undefined;
}
