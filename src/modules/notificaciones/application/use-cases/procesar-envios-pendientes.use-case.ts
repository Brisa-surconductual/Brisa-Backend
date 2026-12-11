import { Injectable } from '@nestjs/common';
import { EnviosPushRepository } from '../../domain/repositories/envios-push.repository';
import { EnviarNotificacionPushUseCase } from './enviar-notificacion-push.use-case';

/** Reintenta los envíos que ya cumplieron su espera y expira los vencidos. */
@Injectable()
export class ProcesarEnviosPendientesUseCase {
  constructor(
    private readonly envios: EnviosPushRepository,
    private readonly enviar: EnviarNotificacionPushUseCase,
  ) {}

  async execute(limite = 50): Promise<number> {
    await this.envios.expirarVencidos();
    const listos = await this.envios.reclamarListos(limite);
    // Un fallo en un envío no debe frenar a los demás ni dejar el lote a medias.
    await Promise.allSettled(
      listos.map((envio) => this.enviar.intentar(envio)),
    );
    return listos.length;
  }
}
