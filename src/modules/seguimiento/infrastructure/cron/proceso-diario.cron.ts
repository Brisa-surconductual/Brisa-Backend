import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, Interval } from '@nestjs/schedule';
import { ProcesoProgramadoRepository } from '../../application/ports/proceso-programado.repository';
import { EjecutarProcesoDiarioUseCase } from '../../application/use-cases/ejecutar-proceso-diario.use-case';
import { diaColombia } from '../../domain/consumo/frecuencia-consumo.calculador';

/** RF-75: una ejecución diaria, recuperada al arrancar si no ocurrió. */
@Injectable()
export class ProcesoDiarioCron implements OnApplicationBootstrap {
  private readonly logger = new Logger(ProcesoDiarioCron.name);

  constructor(
    private readonly proceso: EjecutarProcesoDiarioUseCase,
    private readonly repositorio: ProcesoProgramadoRepository,
  ) {}

  onApplicationBootstrap(): void {
    // Sin esperar: el arranque no depende del proceso.
    void this.recuperar();
  }

  /** El servidor puede haber estado dormido a la hora programada. */
  async recuperar(ahora = new Date()): Promise<void> {
    try {
      if (await this.repositorio.completadaEn(diaColombia(ahora))) return;
    } catch {
      this.logger.error('RF-75: no fue posible revisar la ejecución de hoy.');
      return;
    }
    await this.ejecutar();
  }

  /** Retoma la ejecución que un reinicio dejó a medias. */
  @Interval('seguimiento-reanudar-proceso-rf75', 600_000)
  async reanudar(ahora = new Date()): Promise<void> {
    try {
      if (!(await this.repositorio.interrumpidaEn(diaColombia(ahora)))) return;
    } catch {
      this.logger.error('RF-75: no fue posible revisar la ejecución de hoy.');
      return;
    }
    await this.ejecutar();
  }

  @Cron(process.env.SEGUIMIENTO_PROCESO_CRON ?? '15 0 * * *', {
    name: 'seguimiento-proceso-diario-rf75',
    timeZone: 'America/Bogota',
    waitForCompletion: true,
  })
  async ejecutar(): Promise<void> {
    try {
      await this.proceso.execute();
    } catch {
      this.logger.error('RF-75: falló el proceso diario de Seguimiento.');
    }
  }
}
