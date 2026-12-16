/**
 * RF-69 / RF-67: una unidad es «sin participación» cuando el estudiante no
 * tuvo ninguna interacción (chat o diario) entre sus fechas efectivas, ambas
 * incluidas (`YYYY-MM-DD`, UTC-5).
 */
export function unidadSinParticipacion(
  diasConInteraccion: readonly string[],
  inicio: string,
  fin: string,
): boolean {
  return !diasConInteraccion.some((dia) => dia >= inicio && dia <= fin);
}
