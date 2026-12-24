import { GamificacionNoDisponibleException } from '../../domain/repositories/gamificacion-no-disponible.exception';

/** Si M-04 no responde, M-06 pasa a su modo degradado (503). */
export async function consultarCronograma<T>(
  consulta: () => Promise<T>,
): Promise<T> {
  try {
    return await consulta();
  } catch (error: unknown) {
    throw new GamificacionNoDisponibleException({ cause: error });
  }
}
