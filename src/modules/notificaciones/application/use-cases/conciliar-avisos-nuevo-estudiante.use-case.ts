import { Injectable, Logger } from '@nestjs/common';
import { CAUSA_SERVICIO_PUSH_NO_DISPONIBLE } from '../../domain/enums/causa-notificacion.enum';
import {
  HistorialNotificacionesRepository,
  type AvisoSinCerrar,
} from '../../domain/repositories/historial-notificaciones.repository';
import { codigoDeError } from '../support/codigo-de-error';
import { ActualizarEstadoNotificacionUseCase } from './actualizar-estado-notificacion.use-case';
import { SincronizarHistorialEnvioUseCase } from './sincronizar-historial-envio.use-case';

/** Margen para que un despacho en curso termine antes de darlo por perdido. */
const MINUTOS_SIN_ENVIO = 5;

/**
 * RF-95 / RF-172: cierra en el historial los avisos al equipo que quedaron
 * abiertos, sea porque su envío ya terminó o porque nunca llegó a la cola.
 */
@Injectable()
export class ConciliarAvisosNuevoEstudianteUseCase {
  private readonly logger = new Logger(
    ConciliarAvisosNuevoEstudianteUseCase.name,
  );

  constructor(
    private readonly historial: HistorialNotificacionesRepository,
    private readonly actualizar: ActualizarEstadoNotificacionUseCase,
    private readonly sincronizar: SincronizarHistorialEnvioUseCase,
  ) {}

  async execute(limite: number): Promise<void> {
    const avisos = await this.historial.listarAvisosSinCerrar(
      MINUTOS_SIN_ENVIO,
      limite,
    );
    const resultados = await Promise.allSettled(
      avisos.map((aviso) => this.cerrar(aviso)),
    );
    const fallidos = resultados.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    if (fallidos.length > 0) {
      this.logger.warn(
        `No se concilió el historial de ${fallidos.length} aviso(s): ${fallidos
          .map((r) => codigoDeError(r.reason))
          .join(', ')}`,
      );
    }
  }

  private async cerrar({
    idNotificacion,
    estadoEntrega,
    envio,
  }: AvisoSinCerrar): Promise<void> {
    // El historial solo llega a un resultado de entrega desde PENDIENTE.
    if (estadoEntrega === 'GENERADA') {
      await this.actualizar.execute({ idNotificacion, estado: 'PENDIENTE' });
    }
    if (envio) {
      await this.sincronizar.execute({ idNotificacion, ...envio });
      return;
    }
    await this.actualizar.execute({
      idNotificacion,
      estado: 'FALLIDA',
      causa: CAUSA_SERVICIO_PUSH_NO_DISPONIBLE,
    });
  }
}
