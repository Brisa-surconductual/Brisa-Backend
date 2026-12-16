import type { ResultadoIndicador } from './calculador-indicadores';

export interface ResultadoCierres {
  /** Cierres nuevos registrados en esta ejecución. */
  cerradas: number;
  /** Detalle por indicador y unidad, para la bitácora de RF-82. */
  resultados: ResultadoIndicador[];
}

/** RF-75: cierre de las unidades terminadas de un estudiante. */
export abstract class CierresUnidadPort {
  /**
   * Cierra, en orden y una sola vez, las unidades terminadas cuyos valores de
   * RF-58 y RF-67 ya son definitivos, y completa lo que quedó a medias de
   * cierres anteriores (RF-69 → RF-74).
   */
  abstract registrarDefinitivos(
    idUsuario: string,
    ahora: Date,
  ): Promise<ResultadoCierres>;
}
