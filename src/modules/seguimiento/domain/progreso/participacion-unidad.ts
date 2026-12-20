/**
 * RF-69 / RF-67: una unidad es «sin participación» cuando el estudiante no
 * tuvo ninguna interacción (chat o diario) entre el instante de inicio de la
 * unidad (incluido) y el de fin (excluido, ya es de la siguiente).
 */
export function unidadSinParticipacion(
  instantesConInteraccion: readonly Date[],
  inicio: Date,
  fin: Date,
): boolean {
  return !instantesConInteraccion.some((i) => i >= inicio && i < fin);
}
