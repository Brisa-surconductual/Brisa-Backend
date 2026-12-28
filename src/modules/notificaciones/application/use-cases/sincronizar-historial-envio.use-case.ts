import { Injectable } from '@nestjs/common';
import type { ResultadoEnvioPush } from '../../domain/push.types';
import { causaParaHistorial } from '../../domain/policies/historial-notificacion.policy';
import { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';
import { ActualizarEstadoNotificacionUseCase } from './actualizar-estado-notificacion.use-case';

/**
 * RF-95: refleja en el historial el resultado final de un envío push (RF-94).
 * Solo cambia un aviso PENDIENTE: un envío sin historial, o cuyo aviso ya
 * terminó (p. ej. cancelado al apagar las notificaciones), se ignora.
 */
@Injectable()
export class SincronizarHistorialEnvioUseCase {
  constructor(
    private readonly historial: HistorialNotificacionesRepository,
    private readonly actualizar: ActualizarEstadoNotificacionUseCase,
  ) {}

  async execute({
    idNotificacion,
    estado,
    causa,
    entregadoEn,
  }: Pick<
    ResultadoEnvioPush,
    'idNotificacion' | 'estado' | 'causa' | 'entregadoEn'
  >): Promise<void> {
    // Todavía en curso: el historial sigue PENDIENTE hasta el resultado final.
    if (estado === 'PENDIENTE' || estado === 'EN_PROCESO') return;
    const aviso = await this.historial.buscarPorId(idNotificacion);
    if (aviso?.estadoEntrega !== 'PENDIENTE') return;
    await this.actualizar.execute({
      idNotificacion,
      estado:
        estado === 'CANCELADA' &&
        (causa === 'SIN_MENSAJE_DISPONIBLE' || causa === 'USUARIO_INACTIVO')
          ? 'NO_ENVIADA'
          : estado,
      causa: causaParaHistorial(causa),
      entregadoEn: entregadoEn ?? undefined,
    });
  }
}
