import type { MetricasActividadDiario } from '../../domain/results/metricas-actividad-diario';

import type { MetricaSemanalDiario } from '../../domain/results/metricas-semanales-diario';

export abstract class MetricasActividadDiarioPort {
  abstract obtener(
    idUsuario: string,
    fechaCalculo?: Date,
  ): Promise<
    MetricasActividadDiario & { metricas_semanales: MetricaSemanalDiario[] }
  >;
}
