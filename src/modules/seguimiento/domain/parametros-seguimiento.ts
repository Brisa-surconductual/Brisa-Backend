export interface RangoProgreso {
  nivel: 'INICIAL' | 'EN_AVANCE' | 'AVANZADO' | 'CONSOLIDADO';
  min: number;
  max: number;
}

export interface ParametrosVigentes {
  CRAVING_ELEVADO: number;
  INACTIVIDAD: number;
  AUSENCIA_RUPTURA_RACHA: number;
  NIVEL_CRAVING_SOS: number;
  CLASIFICACION_PROGRESO: RangoProgreso[];
  UMBRAL_TENDENCIA: number;
  RANGO_FRECUENCIA_DIARIA: number;
  MINIMO_ENTRADAS_ANALISIS: number;
  PESOS_ADHERENCIA: Record<
    'chat' | 'diario' | 'gamificacion' | 'notificaciones',
    number
  >;
  PESOS_PROGRESO: Record<'consumo' | 'adherencia' | 'emocional', number>;
  PUNTAJE_EMOCIONAL: Record<string, number>;
  REFERENCIA_CUMPLIMIENTO_DIARIO: 'OPTIMO' | 'MINIMO';
  HORAS_ABANDONO_SESION: number;
}

export type TipoParametro = keyof ParametrosVigentes;
export type ValorParametro = ParametrosVigentes[TipoParametro];

export interface ParametroSeguimiento {
  tipo_parametro: TipoParametro;
  valor: ValorParametro;
  unidad_medida: string;
  fecha_actualizacion: Date;
}

export interface CambioParametroSeguimiento extends ParametroSeguimiento {
  valor_anterior: ValorParametro;
  cambio_aplicado: boolean;
}
