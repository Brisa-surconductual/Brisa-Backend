export type EstadoIndicadorResumen =
  'ACTUALIZADO' | 'CALCULANDO' | 'ERROR_CALCULO' | 'DESACTUALIZADO';

export type IndicadorDelResumen =
  | 'TENDENCIA_CONSUMO'
  | 'ADHERENCIA_GLOBAL'
  | 'DISTRIBUCION_EMOCIONAL'
  | 'NIVEL_PROGRESO'
  | 'RETROALIMENTACION';

export interface EstadoDeIndicador {
  estado: EstadoIndicadorResumen;
  fecha_ultimo_calculo: Date | null;
}

export type TipoValorResumen = 'PROVISIONAL' | 'DEFINITIVO';

export interface LecturaResumen {
  /** Valor de la unidad más reciente con tendencia; `null` si no hay ninguna. */
  tendencia: { valor: string; tipo_valor: TipoValorResumen } | null;
  adherencia: { indice: number | null; tipo_valor: TipoValorResumen } | null;
  /** Etiquetas ya resueltas con el catálogo del diario. */
  emocional: { codigo: string; etiqueta: string }[];
  estados: Partial<Record<IndicadorDelResumen, EstadoDeIndicador>>;
}

/** RF-73 y RF-81: lectura de lo persistido, siempre acotada al usuario recibido. */
export abstract class ResumenSeguimientoRepository {
  abstract leer(idUsuario: string): Promise<LecturaResumen>;
}
