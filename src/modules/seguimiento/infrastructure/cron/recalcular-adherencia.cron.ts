import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { CalcularAdherenciaUseCase } from '../../application/use-cases/calcular-adherencia.use-case';

@Injectable()
export class RecalcularAdherenciaCron {
  private readonly logger = new Logger(RecalcularAdherenciaCron.name);
  private ocupado = false;

  constructor(private readonly adherencia: CalcularAdherenciaUseCase) {}

  @Interval('seguimiento-recalcular-adherencia', 5_000)
  async ejecutar(): Promise<void> {
    if (this.ocupado) return;
    this.ocupado = true;
    try {
      for (
        let i = 0;
        i < 20 && (await this.adherencia.procesarSiguiente());
        i++
      ) {
        // El repositorio termina cuando no hay trabajo disponible.
      }
    } catch {
      this.logger.warn('No se pudo consultar la cola de adherencia.');
    } finally {
      this.ocupado = false;
    }
  }
}
