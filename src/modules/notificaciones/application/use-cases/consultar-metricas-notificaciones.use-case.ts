import { Injectable } from '@nestjs/common';
import { MetricasNotificacionesRepository } from '../../domain/repositories/metricas-notificaciones.repository';

export interface MetricasNotificaciones {
  colaDegradada: number;
  pendientes: number;
  permanenciaEntregadasSegundos: number;
  antiguedadEnEsperaSegundos: number;
  proporcionExpiradas: number;
}

/** RF-97: observabilidad de la cola. Sin datos, cada métrica vale 0. */
@Injectable()
export class ConsultarMetricasNotificacionesUseCase {
  constructor(private readonly metricas: MetricasNotificacionesRepository) {}

  async execute(): Promise<MetricasNotificaciones> {
    const l = await this.metricas.leer();
    return {
      colaDegradada: l.colaDegradada,
      pendientes: l.pendientes,
      permanenciaEntregadasSegundos: l.permanenciaEntregadasSegundos ?? 0,
      antiguedadEnEsperaSegundos: l.antiguedadEnEsperaSegundos ?? 0,
      proporcionExpiradas: l.finalizadas ? l.expiradas / l.finalizadas : 0,
    };
  }
}
