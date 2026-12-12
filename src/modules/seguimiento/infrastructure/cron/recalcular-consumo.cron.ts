import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { CalcularConsumoUseCase } from '../../application/use-cases/calcular-consumo.use-case';

@Injectable()
export class RecalcularConsumoCron {
  private readonly logger = new Logger(RecalcularConsumoCron.name);
  private enCurso = false;

  constructor(private readonly calcular: CalcularConsumoUseCase) {}

  @Interval('seguimiento-recalcular-consumo', 2_000)
  async ejecutar(): Promise<void> {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      for (let i = 0; i < 20; i++)
        if (!(await this.calcular.procesarSiguiente())) break;
    } catch {
      this.logger.warn(
        'No fue posible procesar la cola de frecuencia y tendencia de consumo.',
      );
    } finally {
      this.enCurso = false;
    }
  }
}
