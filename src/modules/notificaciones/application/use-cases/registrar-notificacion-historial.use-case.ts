import { Injectable } from '@nestjs/common';
import type {
  NotificacionHistorial,
  NuevaNotificacionHistorial,
} from '../../domain/entities/notificacion-historial.entity';
import { validarNuevaNotificacion } from '../../domain/policies/historial-notificacion.policy';
import { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';

/**
 * RF-95: deja constancia de una notificación generada, enviada o descartada
 * (con su causa). Es idempotente por usuario, evento e id_evento. No modifica
 * los datos de origen.
 */
@Injectable()
export class RegistrarNotificacionHistorialUseCase {
  constructor(private readonly historial: HistorialNotificacionesRepository) {}

  async execute(
    nueva: NuevaNotificacionHistorial,
  ): Promise<{ creada: boolean; notificacion: NotificacionHistorial }> {
    validarNuevaNotificacion(nueva);
    return this.historial.registrar({
      ...nueva,
      idEvento: nueva.idEvento.trim(),
    });
  }
}
