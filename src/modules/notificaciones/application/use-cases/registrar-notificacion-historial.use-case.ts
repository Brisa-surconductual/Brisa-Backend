import { Injectable } from '@nestjs/common';
import type {
  NotificacionHistorial,
  NuevaNotificacionHistorial,
} from '../../domain/entities/notificacion-historial.entity';
import { CAUSA_OPT_OUT_ACTIVO } from '../../domain/enums/causa-notificacion.enum';
import { validarNuevaNotificacion } from '../../domain/policies/historial-notificacion.policy';
import { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';
import { PreferenciaNotificacionesRepository } from '../../domain/repositories/preferencia-notificaciones.repository';

/**
 * RF-95: deja constancia de una notificación generada, enviada o descartada
 * (con su causa). Es idempotente por usuario, evento e id_evento. No modifica
 * los datos de origen.
 *
 * RF-96: si el destinatario tiene las notificaciones desactivadas, el evento
 * se registra `NO_ENVIADA` con causa `OPT_OUT_ACTIVO`; no se reenvía al encender.
 */
@Injectable()
export class RegistrarNotificacionHistorialUseCase {
  constructor(
    private readonly historial: HistorialNotificacionesRepository,
    private readonly preferencias: PreferenciaNotificacionesRepository,
  ) {}

  async execute(
    nueva: NuevaNotificacionHistorial,
  ): Promise<{ creada: boolean; notificacion: NotificacionHistorial }> {
    validarNuevaNotificacion(nueva);
    const apagadas = await this.preferencias.desactivadas([nueva.idUsuario]);
    const descartada = apagadas.has(nueva.idUsuario);
    return this.historial.registrar({
      ...nueva,
      ...(descartada && nueva.estadoEntrega !== 'NO_ENVIADA'
        ? { estadoEntrega: 'NO_ENVIADA', causa: CAUSA_OPT_OUT_ACTIVO }
        : {}),
      idEvento: nueva.idEvento.trim(),
    });
  }
}
