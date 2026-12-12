import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BarridoSesionesChatUseCase } from '../../application/use-cases/barrido-sesiones-chat.use-case';

@Injectable()
export class BarridoSesionesChatCron {
  private readonly logger = new Logger(BarridoSesionesChatCron.name);

  constructor(private readonly barrido: BarridoSesionesChatUseCase) {}

  @Cron(process.env.SEGUIMIENTO_CHAT_CRON ?? '0 15 0 * * *', {
    name: 'seguimiento-barrido-chat',
    timeZone: 'America/Bogota',
    waitForCompletion: true,
  })
  async ejecutar(): Promise<void> {
    try {
      await this.barrido.execute();
    } catch {
      this.logger.error('Falló el barrido de consolidación del chat.');
    }
  }
}
