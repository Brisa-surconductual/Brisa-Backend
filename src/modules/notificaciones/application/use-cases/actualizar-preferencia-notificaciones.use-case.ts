import { Injectable } from '@nestjs/common';
import type { ResultadoCambioPreferencia } from '../../domain/entities/preferencia-notificaciones.entity';
import { PreferenciaNotificacionesRepository } from '../../domain/repositories/preferencia-notificaciones.repository';

/**
 * RF-96: enciende o apaga las notificaciones del propio usuario. Apagar cancela
 * lo pendiente y registra el cambio; no restringe ningún módulo ni avisa al
 * equipo. Repetir el mismo valor no cambia nada.
 */
@Injectable()
export class ActualizarPreferenciaNotificacionesUseCase {
  constructor(
    private readonly preferencias: PreferenciaNotificacionesRepository,
  ) {}

  execute(
    idUsuario: string,
    activas: boolean,
  ): Promise<ResultadoCambioPreferencia> {
    return this.preferencias.cambiar(idUsuario, activas);
  }
}
