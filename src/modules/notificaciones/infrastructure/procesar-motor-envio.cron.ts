import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { MotorEnvioNotificacionUseCase } from '../application/use-cases/motor-envio-notificacion.use-case';

@Injectable()
export class ProcesarMotorEnvioCron {
  private readonly logger = new Logger(ProcesarMotorEnvioCron.name);
  private enCurso = false;
  constructor(private readonly motor: MotorEnvioNotificacionUseCase) {}

  @Interval('procesar-motor-envio', 15_000)
  async ejecutar(): Promise<void> {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      await this.motor.procesarPendientes();
    } catch {
      this.logger.warn('No fue posible procesar la cola del motor.');
    } finally {
      this.enCurso = false;
    }
  }
}
