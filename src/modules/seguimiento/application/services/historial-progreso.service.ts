import { Injectable } from '@nestjs/common';
import type { UnidadHistorica } from '../../domain/historico/historico-indicador';
import { HistorialProgresoRepository } from '../ports/historial-progreso.repository';

/**
 * RF-71: historial de progreso por unidad temporal (puntaje, nivel, tendencia,
 * adherencia, craving, racha al cierre y alertas), sobre registros ya
 * calculados. Reutilizable por otras historias.
 */
@Injectable()
export class HistorialProgresoService {
  constructor(private readonly historial: HistorialProgresoRepository) {}

  /** Con `idsAbiertas` agrega las unidades sin cierre (RF-76). */
  listar(
    idUsuario: string,
    idsAbiertas: readonly string[] = [],
  ): Promise<UnidadHistorica[]> {
    return this.historial.leer(idUsuario, idsAbiertas);
  }
}
