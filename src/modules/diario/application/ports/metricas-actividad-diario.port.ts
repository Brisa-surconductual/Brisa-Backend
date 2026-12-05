import type { MetricasActividadDiario } from '../../domain/results/metricas-actividad-diario';

export abstract class MetricasActividadDiarioPort {
  abstract obtener(
    idUsuario: string,
    fechaCalculo?: Date,
  ): Promise<MetricasActividadDiario>;
}
