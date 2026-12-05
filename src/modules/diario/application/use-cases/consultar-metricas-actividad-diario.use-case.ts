import { Injectable } from '@nestjs/common';
import { MetricasActividadDiarioRepository } from '../../domain/repositories/metricas-actividad-diario.repository';
import { MetricasActividadDiarioPort } from '../ports/metricas-actividad-diario.port';

@Injectable()
export class ConsultarMetricasActividadDiarioUseCase implements MetricasActividadDiarioPort {
  constructor(
    private readonly repositorio: MetricasActividadDiarioRepository,
  ) {}

  async obtener(idUsuario: string, fechaCalculo?: Date) {
    const actividad = await this.repositorio.obtener(idUsuario, fechaCalculo);
    const metricas_semanales =
      await this.repositorio.listarSemanales(idUsuario);
    return { ...actividad, metricas_semanales };
  }
}
