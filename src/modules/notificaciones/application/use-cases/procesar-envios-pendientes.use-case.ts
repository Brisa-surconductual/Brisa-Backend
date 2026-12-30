import { Injectable } from '@nestjs/common';
import { EnviosPushRepository } from '../../domain/repositories/envios-push.repository';
import { EnviarNotificacionPushUseCase } from './enviar-notificacion-push.use-case';
import { ConciliarAvisosNuevoEstudianteUseCase } from './conciliar-avisos-nuevo-estudiante.use-case';
import {
  ejecutarConTope,
  ENVIOS_SIMULTANEOS,
} from '../support/ejecutar-con-tope';

/**
 * Reintenta los envíos que ya cumplieron su espera, expira los vencidos y
 * concilia el historial con sus resultados.
 */
@Injectable()
export class ProcesarEnviosPendientesUseCase {
  constructor(
    private readonly envios: EnviosPushRepository,
    private readonly enviar: EnviarNotificacionPushUseCase,
    private readonly conciliar: ConciliarAvisosNuevoEstudianteUseCase,
  ) {}

  async execute(limite = 50): Promise<number> {
    await this.envios.expirarVencidos();
    const listos = await this.envios.reclamarListos(limite);
    // Un fallo en un envío no debe frenar a los demás ni dejar el lote a medias.
    await ejecutarConTope(listos, ENVIOS_SIMULTANEOS, (envio) =>
      this.enviar.intentar(envio),
    );
    await this.conciliar.execute(limite);
    return listos.length;
  }
}
