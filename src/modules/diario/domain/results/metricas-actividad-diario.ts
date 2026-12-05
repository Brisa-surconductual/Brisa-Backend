export interface MetricasActividadDiario {
  total_dias_activos: number;
  racha_activa: number;
  racha_maxima_historica: number;
  fecha_ultimo_dia_activo: string | null;
  marca_temporal_calculo: string;
  calculo_completo: boolean;
  version_metricas: string;
}
