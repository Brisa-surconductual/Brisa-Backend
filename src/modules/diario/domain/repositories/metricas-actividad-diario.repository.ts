import type { MetricasActividadDiario } from '../results/metricas-actividad-diario';

import type { MetricaSemanalDiario } from '../results/metricas-semanales-diario';

export interface EventoEntradaRegistrada {
  evento: 'ENTRADA_REGISTRADA';
  version_evento: string;
  payload: {
    id_entrada: string;
    id_usuario: string;
    fecha_hora_registro: string;
    fecha_local: string;
  };
}

export interface EventoOutboxDiario {
  idEvento: string;
  mensaje: EventoEntradaRegistrada;
}

export interface UnidadParaMetricas {
  id_unidad_temporal: string;
  fecha_inicio_efectiva: string;
  fecha_fin_efectiva: string;
}

export interface LoteActividadDiario {
  idUsuario: string;
  eventos: EventoOutboxDiario[];
}

export abstract class MetricasActividadDiarioRepository {
  abstract obtener(
    idUsuario: string,
    fechaCalculo?: Date,
  ): Promise<MetricasActividadDiario>;

  abstract listarPendientes(
    limite: number,
    maxIntentos: number,
  ): Promise<EventoOutboxDiario[]>;

  abstract listarSemanales(idUsuario: string): Promise<MetricaSemanalDiario[]>;

  abstract registrarFalloCronograma(
    idUsuario: string,
    idsEvento: string[],
    maxIntentos: number,
  ): Promise<number>;

  abstract procesar(
    idUsuario: string,
    idsEvento: string[],
    maxIntentos: number,
    unidades: UnidadParaMetricas[] | null,
  ): Promise<{
    procesados: number;
    fallo: boolean;
    codigo_error: string | null;
  }>;
}
