import type { FlujosUnidad } from '../../domain/repositories/activacion-cronograma.repository';

/**
 * Lectura de las conversaciones (M03) ligadas a las unidades temporales, para
 * no dejar un flujo sin su unidad, sus días o sus contenidos.
 */
export abstract class FlujosDeUnidadPort {
  abstract consultar(idUnidadTemporal: string): Promise<FlujosUnidad>;

  /** Si un nodo de un flujo en borrador o publicado de la unidad usa el contenido. */
  abstract usaContenido(
    idUnidadTemporal: string,
    idContenido: string,
  ): Promise<boolean>;
}
