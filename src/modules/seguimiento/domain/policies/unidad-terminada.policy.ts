/** Instantes efectivos de una unidad (RF-22, con las pausas de RF-22B). */
export interface LimitesUnidad {
  inicio_instante: Date;
  /** Exclusivo: en este instante la unidad ya terminó. */
  fin_instante: Date;
}

/** RF-75: la única regla de «la unidad terminó», por instante y no por día. */
export function unidadTerminada(
  { fin_instante }: Pick<LimitesUnidad, 'fin_instante'>,
  ahora: Date,
): boolean {
  return fin_instante <= ahora;
}

/** La siguiente empieza a la hora en que termina la anterior, no a las 00:00. */
export function unidadIniciada(
  { inicio_instante }: Pick<LimitesUnidad, 'inicio_instante'>,
  ahora: Date,
): boolean {
  return inicio_instante <= ahora;
}

export function unidadVigente(unidad: LimitesUnidad, ahora: Date): boolean {
  return unidadIniciada(unidad, ahora) && !unidadTerminada(unidad, ahora);
}

/** Próxima hora a la que hay que volver a calcular; `unidades` va en orden. */
export function proximoCierreUnidades(
  unidades: readonly Pick<LimitesUnidad, 'fin_instante'>[],
  ahora: Date,
): Date | null {
  return unidades.find((u) => !unidadTerminada(u, ahora))?.fin_instante ?? null;
}
