import type { MetricaSemanalDiario } from './metricas-semanales-diario';

// RF-51: contrato estable entre M-02 (Diario) y M-05 (Seguimiento).
// Agregar campos opcionales no cambia la versión; cambiar o quitar campos sí.
export const VERSION_DATOS_DIARIO = 'M02_DIARIO_v1.0';
export const MODULO_ORIGEN_DATOS_DIARIO = 'M-02';

export const CATEGORIAS_DATOS_DIARIO = [
  'DATOS_ESTRUCTURADOS',
  'METRICAS_ACTIVIDAD',
] as const;
export type CategoriaDatosDiario = (typeof CATEGORIAS_DATOS_DIARIO)[number];

/** Solicitud de M-05. Los opcionales ausentes toman el valor por defecto del RF. */
export interface SolicitudDatosDiarioSeguimiento {
  id_usuario: string;
  periodo_inicio?: string | null;
  periodo_fin?: string | null;
  categorias_solicitadas?: readonly CategoriaDatosDiario[] | null;
  unidad_temporal_referencia?: string | null;
  /** RF-54: una entrada concreta, sin recorte por período ni cronograma. Solo por el puerto. */
  id_entrada?: string | null;
}

export interface PeriodoEfectivoSeguimiento {
  inicio_efectivo: string;
  fin_efectivo: string;
  ajustado: boolean;
}

export interface EntradaSeguimientoDiario {
  id_entrada: string;
  estado_emocional: string;
  /** Versión del catálogo con la que se interpreta `estado_emocional`. */
  version_catalogo_estado: number;
  nivel_deseo_consumo: number | null;
  deseo_no_seguro: boolean;
  fecha_hora_registro: string;
}

export interface DatosEstructuradosSeguimiento {
  datos_disponibles: boolean;
  total_entradas_retornadas: number;
  entradas: EntradaSeguimientoDiario[];
}

export interface ActividadDiariaSeguimiento {
  fecha: string;
  actividad: 0 | 1;
}

export interface UnidadReferenciaSeguimiento {
  id_unidad_temporal: string;
  fecha_inicio_efectiva: string;
  fecha_fin_efectiva: string;
  /** false: RF-50 aún no calculó la unidad; las métricas van en cero. */
  calculada: boolean;
  dias_unidad: number | null;
  frecuencia_uso_semanal: number;
  porcentaje_cumplimiento_minimo: number;
  porcentaje_cumplimiento_optimo: number;
  marca_temporal_calculo: string | null;
}

export type EstadoMetricasSeguimiento =
  'CALCULADAS' | 'SIN_CALCULO_PREVIO' | 'NO_DISPONIBLES';

export interface MetricasActividadSeguimiento {
  estado: EstadoMetricasSeguimiento;
  datos_disponibles: boolean;
  mensaje: string | null;
  metricas_vigentes: boolean;
  entradas_sin_reflejo_en_metricas: number | null;
  marca_temporal_calculo: string | null;
  calculo_completo: boolean | null;
  total_dias_activos: number | null;
  racha_activa: number | null;
  racha_maxima_historica: number | null;
  unidad_temporal_referencia: UnidadReferenciaSeguimiento | null;
  metricas_semanales: MetricaSemanalDiario[];
  indice_actividad_binaria: ActividadDiariaSeguimiento[];
}

export interface DatosDiarioSeguimiento {
  id_usuario: string;
  periodo: PeriodoEfectivoSeguimiento;
  marca_temporal_exposicion: string;
  integridad: { modulo_origen: string; version: string };
  categorias_retornadas: CategoriaDatosDiario[];
  datos_estructurados?: DatosEstructuradosSeguimiento;
  metricas_actividad?: MetricasActividadSeguimiento;
}
