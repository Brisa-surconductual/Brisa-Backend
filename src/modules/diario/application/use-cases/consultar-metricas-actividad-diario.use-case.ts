import { Injectable } from '@nestjs/common';
import { MetricasActividadDiarioRepository } from '../../domain/repositories/metricas-actividad-diario.repository';
import { MetricasActividadDiarioPort } from '../ports/metricas-actividad-diario.port';

@Injectable()
export class ConsultarMetricasActividadDiarioUseCase implements MetricasActividadDiarioPort {
  constructor(
    private readonly repositorio: MetricasActividadDiarioRepository,
  ) {}

  obtener(idUsuario: string, fechaCalculo?: Date) {
    return this.repositorio.obtener(idUsuario, fechaCalculo);
  }
}
