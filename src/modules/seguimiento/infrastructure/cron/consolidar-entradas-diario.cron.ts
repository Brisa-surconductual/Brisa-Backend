import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConsolidarEntradasDiarioUseCase } from '../../application/use-cases/consolidar-entradas-diario.use-case';

@Injectable()
export class ConsolidarEntradasDiarioCron {
  private readonly logger = new Logger(ConsolidarEntradasDiarioCron.name);

  constructor(private readonly consolidar: ConsolidarEntradasDiarioUseCase) {}

  @Cron(process.env.SEGUIMIENTO_DIARIO_CRON ?? '*/10 * * * * *', {
    name: 'seguimiento-consolidar-diario',
    timeZone: 'America/Bogota',
    waitForCompletion: true,
  })
  async ejecutar(): Promise<void> {
    try {
      await this.consolidar.execute();
    } catch {
      this.logger.error('Falló la consolidación de entradas del diario.');
    }
  }
}
