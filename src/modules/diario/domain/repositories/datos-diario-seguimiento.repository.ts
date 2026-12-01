import type { MetricaSemanalDiario } from '../results/metricas-semanales-diario';

export interface PeriodoSeguimientoDiario {
  fecha_inicio: string | null;
  fecha_fin: string | null;
}

export interface SolicitudSeguimientoDiario {
  idModulo: string;
  idUsuario: string | null;
  periodo: PeriodoSeguimientoDiario;
}

export interface EntradaSeguimientoDiario {
  id_entrada: string;
  codigo_estado: string;
  nivel_deseo_consumo: number | null;
  deseo_no_seguro: boolean;
  fecha_hora_registro: string;
}

export interface MetricasSeguimientoDiario {
  total_dias_activos: number;
  racha_activa: number;
  racha_maxima_historica: number;
  marca_temporal_calculo: string | null;
  calculo_completo: boolean;
}

export interface DatosDiarioSeguimiento {
  version: 'M02_DIARIO_v1.0';
  entradas: EntradaSeguimientoDiario[];
  indice_actividad_binaria: { fecha: string; actividad: 0 | 1 }[];
  metricas: MetricasSeguimientoDiario | null;
  metricas_semanales: MetricaSemanalDiario[];
  metricas_vigentes: boolean;
  entradas_sin_reflejo_en_metricas: number | null;
  periodo_ajustado?: true;
  periodo_inicio_efectivo?: string;
}

export abstract class DatosDiarioSeguimientoRepository {
  abstract consultar(
    solicitud: SolicitudSeguimientoDiario & { idUsuario: string },
  ): Promise<DatosDiarioSeguimiento | null>;

  abstract auditarRechazo(
    solicitud: SolicitudSeguimientoDiario,
    motivo: 'MODULO_NO_AUTORIZADO' | 'DIARIO_CONSULTA_INVALIDA',
  ): Promise<void>;
}
