import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ColaRecalculoRepository } from '../../application/ports/cola-recalculo.repository';
import { configuracionRecalculo } from '../../application/services/configuracion-recalculo';
import { ProcesarRecalculoUseCase } from '../../application/use-cases/procesar-recalculo.use-case';

const TRABAJOS_POR_TURNO = 20;

@Injectable()
export class RecalculoCron {
  private readonly logger = new Logger(RecalculoCron.name);
  private readonly configuracion = configuracionRecalculo();
  private enCurso = false;

  constructor(
    private readonly motor: ProcesarRecalculoUseCase,
    private readonly cola: ColaRecalculoRepository,
  ) {}

  @Interval('seguimiento-recalculo-rf56', 1_000)
  async ejecutar(): Promise<void> {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      const { colgadoMs, maxIntentos } = this.configuracion;
      await this.cola.recuperarColgados(colgadoMs, maxIntentos);
      for (let i = 0; i < TRABAJOS_POR_TURNO; i++)
        if (!(await this.motor.procesarSiguiente())) break;
    } catch {
      this.logger.warn('No fue posible procesar la cola de recálculo.');
    } finally {
      this.enCurso = false;
    }
  }

  @Interval('seguimiento-cierres-unidad-rf56', 60_000)
  async revisarCierres(): Promise<void> {
    try {
      await this.cola.encolarCierresVencidos();
      await this.cola.purgarFinalizados();
    } catch {
      this.logger.warn('No fue posible revisar los cierres de unidad.');
    }
  }
}
