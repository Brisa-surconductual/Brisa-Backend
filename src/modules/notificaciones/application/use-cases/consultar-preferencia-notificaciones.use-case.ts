import { Injectable } from '@nestjs/common';
import type { PreferenciaNotificaciones } from '../../domain/entities/preferencia-notificaciones.entity';
import { PreferenciaNotificacionesRepository } from '../../domain/repositories/preferencia-notificaciones.repository';

/** RF-96: cada usuario consulta solo su propia preferencia. */
@Injectable()
export class ConsultarPreferenciaNotificacionesUseCase {
  constructor(
    private readonly preferencias: PreferenciaNotificacionesRepository,
  ) {}

  execute(idUsuario: string): Promise<PreferenciaNotificaciones> {
    return this.preferencias.obtener(idUsuario);
  }
}
