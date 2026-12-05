import type { MetricasActividadDiario } from '../results/metricas-actividad-diario';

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

  abstract procesar(
    idUsuario: string,
    idsEvento: string[],
    maxIntentos: number,
  ): Promise<{ procesados: number; fallo: boolean }>;
}
