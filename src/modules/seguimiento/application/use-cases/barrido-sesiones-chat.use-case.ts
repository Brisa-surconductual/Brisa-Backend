import { Injectable, Logger } from '@nestjs/common';
import type { IdentidadSesionSeguimiento } from '../../../chat/application/ports/variables-etiquetadas.port';
import { VariablesEtiquetadasPort } from '../../../chat/application/ports/variables-etiquetadas.port';
import { ConsolidacionChatPort } from '../ports/consolidacion-chat.port';
import type { SolicitudConsolidacion } from '../../domain/consolidacion-chat';
import { ConsolidarSesionChatUseCase } from './consolidar-sesion-chat.use-case';

const lote = 50;

@Injectable()
export class BarridoSesionesChatUseCase {
  private readonly logger = new Logger(BarridoSesionesChatUseCase.name);

  constructor(
    private readonly chat: VariablesEtiquetadasPort,
    private readonly repositorio: ConsolidacionChatPort,
    private readonly consolidar: ConsolidarSesionChatUseCase,
  ) {}

  async execute(ahora = new Date()): Promise<void> {
    await this.reintentarPendientes(ahora);
    await this.buscarAbandonos(ahora);
    await this.repositorio.retroetiquetarProvisionales();
  }

  private async buscarAbandonos(ahora: Date): Promise<void> {
    const horas = await this.repositorio.obtenerHorasAbandono();
    const corte = new Date(ahora.getTime() - horas * 60 * 60 * 1000);
    let cursor: string | null = null;
    let sesiones: IdentidadSesionSeguimiento[];
    do {
      sesiones = await this.chat.listarCandidatasAbandono(corte, cursor, lote);
      if (sesiones.length === 0) return;
      const procesadas = await this.repositorio.excluirAbandonosProcesados(
        sesiones.map((s) => s.id_sesion),
      );
      for (const sesion of sesiones) {
        if (!procesadas.has(sesion.id_sesion)) {
          await this.procesar({
            ...sesion,
            origen: 'ABANDONO',
            anterior_a: corte.toISOString(),
          });
        }
      }
      cursor = sesiones[sesiones.length - 1].id_sesion;
    } while (sesiones.length === lote);
  }

  private async reintentarPendientes(ahora: Date): Promise<void> {
    // Un lote finito también protege el barrido cuando falla el registro del reintento.
    const pendientes = await this.repositorio.listarPendientes(ahora, lote);
    for (const pendiente of pendientes) await this.procesar(pendiente);
  }

  private async procesar(solicitud: SolicitudConsolidacion): Promise<void> {
    try {
      await this.consolidar.execute(solicitud);
    } catch {
      this.logger.error(
        'No fue posible confirmar ni registrar una consolidación pendiente.',
      );
    }
  }
}
