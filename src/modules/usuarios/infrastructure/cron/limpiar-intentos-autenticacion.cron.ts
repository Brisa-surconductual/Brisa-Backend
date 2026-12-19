import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { IntentosAutenticacionRepository } from '../../domain/repositories/intentos-autenticacion.repository';
import { PoliticaIntentosAutenticacion } from '../../domain/policies/intentos-autenticacion.policy';

@Injectable()
export class LimpiarIntentosAutenticacionCron {
  private readonly logger = new Logger(LimpiarIntentosAutenticacionCron.name);

  constructor(
    private readonly intentos: IntentosAutenticacionRepository,
    private readonly politica: PoliticaIntentosAutenticacion,
  ) {}

  @Cron('*/5 * * * *')
  async ejecutar(): Promise<void> {
    const eliminados = await this.intentos.limpiarVencidos(
      this.politica.limites.ventanaMs,
    );
    if (eliminados > 0)
      this.logger.log(
        `Se eliminaron ${eliminados} contadores de autenticación vencidos.`,
      );
  }
}
