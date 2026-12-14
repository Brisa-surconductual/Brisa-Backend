export type Indicador =
  | 'FRECUENCIA_CONSUMO'
  | 'TENDENCIA_CONSUMO'
  | 'RACHA'
  | 'PATRONES_CRAVING'
  | 'DISTRIBUCION_EMOCIONAL'
  | 'CRAVING_UNIDAD'
  | 'EPISODIOS_CRAVING'
  | 'ASOCIACION_EMOCION_CRAVING'
  | 'ADHERENCIA_SESIONES'
  | 'USO_DIARIO'
  | 'ADHERENCIA_GLOBAL'
  | 'INACTIVIDAD'
  | 'PUNTAJE_PROGRESO'
  | 'NIVEL_PROGRESO'
  | 'LOGROS'
  | 'RETROALIMENTACION'
  | 'VISTA_COHORTE';

export interface ResultadoIndicador {
  indicador: Indicador;
  estado: 'ACTUALIZADO' | 'DESACTUALIZADO' | 'ERROR_CALCULO';
  version?: string;
  error?: string;
  /** Datos adicionales que se guardan en la bitácora de RF-82. */
  evidencia?: Record<string, unknown>;
}

export interface ResultadoCalculo {
  indicadores: ResultadoIndicador[];
  /** `undefined` no toca la agenda; `null` indica que no quedan cierres. */
  proximoCierre?: Date | null;
  reintentar?: boolean;
}

export interface CalculadorIndicadores {
  readonly indicadores: readonly Indicador[];
  /** Calcula y persiste; devuelve el estado de cada indicador solicitado. */
  calcular(
    idUsuario: string,
    solicitados: Indicador[],
    ahora: Date,
  ): Promise<ResultadoCalculo>;
}

export const CALCULADORES_INDICADORES = Symbol('CALCULADORES_INDICADORES');
