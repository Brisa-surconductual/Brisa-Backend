import { Injectable, Logger } from '@nestjs/common';
import {
  CronogramaUbicacionPort,
  type UnidadesEfectivasUsuario,
} from '../../../cronograma/application/ports/cronograma-ubicacion.port';
import { MetricasActividadDiarioRepository } from '../../domain/repositories/metricas-actividad-diario.repository';

@Injectable()
export class ProcesarMetricasDiarioUseCase {
  private readonly logger = new Logger(ProcesarMetricasDiarioUseCase.name);

  constructor(
    private readonly repositorio: MetricasActividadDiarioRepository,
    private readonly cronograma: CronogramaUbicacionPort,
  ) {}

  async execute(
    idUsuario: string,
    idsEvento: string[],
    maxIntentos: number,
  ): Promise<void> {
    let calendario: UnidadesEfectivasUsuario;
    try {
      calendario = await this.cronograma.unidadesEfectivasUsuario(idUsuario);
    } catch {
      const pendientes = await this.repositorio.registrarFalloCronograma(
        idUsuario,
        idsEvento,
        maxIntentos,
      );
      if (pendientes > 0) {
        this.logger.warn(
          'RF-50: no se pudieron obtener las unidades efectivas de Cronograma.',
        );
        throw new Error(
          'No se pudieron obtener las unidades efectivas de Cronograma.',
        );
      }
      return;
    }
    const resultado = await this.repositorio.procesar(
      idUsuario,
      idsEvento,
      maxIntentos,
      calendario.tiene_cronograma ? calendario.unidades : null,
    );
    if (resultado.codigo_error === 'DR010') {
      this.logger.error(
        'RF-50 DR010: Cronograma entregó unidades efectivas inválidas o desactualizadas.',
      );
    }
    if (resultado.fallo)
      throw new Error('No se pudieron recalcular las métricas de Diario.');
  }
}
