import { Injectable } from '@nestjs/common';
import type { NotificacionHistorial } from '../../domain/entities/notificacion-historial.entity';
import { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';
import { NotificacionNoEncontradaException } from '../exceptions/notificacion-no-encontrada.exception';

/**
 * Guarda «leída en la campanita» una sola vez. Es independiente de «abierta»
 * y no toca las métricas. Solo el destinatario puede marcarla.
 */
@Injectable()
export class MarcarNotificacionLeidaUseCase {
  constructor(private readonly historial: HistorialNotificacionesRepository) {}

  async execute(
    idUsuario: string,
    idNotificacion: string,
  ): Promise<NotificacionHistorial> {
    const marcada = await this.historial.marcarLeida(
      idUsuario,
      idNotificacion,
      new Date(),
    );
    if (!marcada) throw new NotificacionNoEncontradaException();
    return marcada;
  }
}
