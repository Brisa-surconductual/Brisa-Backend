import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { CalcularIndicadoresClinicosUseCase } from '../../application/use-cases/calcular-indicadores-clinicos.use-case';

@Injectable()
export class RecalcularIndicadoresClinicosCron {
  private readonly logger = new Logger(RecalcularIndicadoresClinicosCron.name);
  private enCurso = false;

  constructor(private readonly calcular: CalcularIndicadoresClinicosUseCase) {}

  @Interval('seguimiento-recalcular-indicadores-clinicos', 2_000)
  async ejecutar(): Promise<void> {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      for (let i = 0; i < 20; i++) {
        if (!(await this.calcular.procesarSiguiente())) break;
      }
    } catch {
      this.logger.warn('No se pudo procesar la cola de indicadores clínicos.');
    } finally {
      this.enCurso = false;
    }
  }
}
