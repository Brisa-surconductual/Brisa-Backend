import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EvaluarInactividadUseCase } from '../../application/use-cases/evaluar-inactividad.use-case';

@Injectable()
export class EvaluarInactividadCron {
  private readonly logger = new Logger(EvaluarInactividadCron.name);

  constructor(private readonly caso: EvaluarInactividadUseCase) {}

  @Cron(process.env.SEGUIMIENTO_CRON_INACTIVIDAD ?? '10 0 * * *', {
    name: 'seguimiento-evaluar-inactividad',
    timeZone: 'America/Bogota',
    waitForCompletion: true,
  })
  async ejecutar(): Promise<void> {
    try {
      await this.caso.ejecutarEvaluacionDiaria();
    } catch {
      this.logger.error(
        'No fue posible ejecutar el proceso diario de inactividad.',
      );
    }
  }
}
