export interface MetricaSemanalDiario {
  id_unidad_temporal: string;
  fecha_inicio_efectiva: string;
  fecha_fin_efectiva: string;
  dias_unidad: number;
  frecuencia_uso_semanal: number;
  porcentaje_cumplimiento_minimo: number;
  porcentaje_cumplimiento_optimo: number;
  marca_temporal_calculo: string;
}
