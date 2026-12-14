import type { EstadoResolucionAlerta } from '../enums/estado-resolucion-alerta.enum';

/** Tipo de alerta generada por M05 (RF-63 craving elevado, RF-68 inactividad). */
export type TipoAlerta = 'CRAVING_ELEVADO' | 'INACTIVIDAD';

/** Requerimiento de M05 que generó la alerta. */
export type FuenteAlerta = 'RF-63' | 'RF-68';

/** Alerta con su estado de resolución ya resuelto por M-8 (RF-129). */
export interface AlertaResuelta {
  id_alerta: string;
  estado_resolucion: EstadoResolucionAlerta;
  fecha_resolucion: string | null;
}

/** RF-56: situación del último cálculo de un indicador. */
export interface EstadoCalculoIndicador {
  estado: 'ACTUALIZADO' | 'CALCULANDO' | 'ERROR_CALCULO' | 'DESACTUALIZADO';
  fecha_ultimo_calculo: string | null;
}

/** null: M05 nunca ha calculado ese indicador para el participante. */
export interface EstadosIndicadores {
  tasa_adherencia: EstadoCalculoIndicador | null;
  dias_con_registro: EstadoCalculoIndicador | null;
  tendencia_consumo: EstadoCalculoIndicador | null;
  nivel_progreso: EstadoCalculoIndicador | null;
}

export interface IndicadoresAdherencia {
  tasa_adherencia: number | null;
  dias_con_registro: number | null;
}

export interface IndicadoresProgreso {
  nivel_progreso: string | null;
  unidades_completadas: number;
}
