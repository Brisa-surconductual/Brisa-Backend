import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { PersistenciaArbolConversacionalException } from '../exceptions/persistencia-arbol-conversacional.exception';

/**
 * Deja pasar las excepciones de negocio y de HTTP; cualquier otro fallo
 * (base de datos, red) se oculta tras una excepción genérica.
 */
export async function ejecutarSeguro<T>(
  operacion: () => Promise<T>,
): Promise<T> {
  try {
    return await operacion();
  } catch (error: unknown) {
    if (error instanceof ExcepcionDominio) throw error;
    throw new PersistenciaArbolConversacionalException(error);
  }
}
