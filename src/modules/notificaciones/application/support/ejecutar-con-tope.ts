/** Envíos simultáneos que admite cada cola de notificaciones. */
export const ENVIOS_SIMULTANEOS = 10;

/**
 * Como `Promise.allSettled`, pero con `tope` puestos como máximo: cada uno toma
 * el siguiente elemento al quedar libre. Los resultados conservan el orden.
 */
export async function ejecutarConTope<T, R>(
  elementos: readonly T[],
  tope: number,
  tarea: (elemento: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const resultados: PromiseSettledResult<R>[] = [];
  let siguiente = 0;
  const puesto = async () => {
    while (siguiente < elementos.length) {
      const i = siguiente++;
      try {
        resultados[i] = {
          status: 'fulfilled',
          value: await tarea(elementos[i]),
        };
      } catch (reason: unknown) {
        resultados[i] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(tope, elementos.length) }, puesto),
  );
  return resultados;
}
