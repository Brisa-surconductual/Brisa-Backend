import { ReglaGamificacionException } from '../exceptions/regla-gamificacion.exception';

export function exigir(
  condicion: boolean,
  codigo: string,
  mensaje: string,
): void {
  if (!condicion) throw new ReglaGamificacionException(codigo, mensaje);
}

export const tieneTexto = (valor: string | null): boolean =>
  valor !== null && valor.trim().length > 0;

export function exigirVersion(version: number): void {
  exigir(
    Number.isInteger(version) && version > 0,
    'VERSION_INVALIDA',
    'La versión debe ser un entero positivo.',
  );
}
