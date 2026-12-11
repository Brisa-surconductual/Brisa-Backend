import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ProcesarEnviosPendientesUseCase } from '../application/use-cases/procesar-envios-pendientes.use-case';

/** Reintenta cada ~15 s los envíos push que cumplieron su espera (RF-94). */
@Injectable()
export class ProcesarEnviosPushCron {
  private readonly logger = new Logger(ProcesarEnviosPushCron.name);
  private enCurso = false;

  constructor(private readonly procesar: ProcesarEnviosPendientesUseCase) {}

  @Interval('procesar-envios-push', 15_000)
  async ejecutar(): Promise<void> {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      await this.procesar.execute();
    } catch {
      this.logger.warn('No fue posible procesar los envíos push pendientes.');
    } finally {
      this.enCurso = false;
    }
  }
}
