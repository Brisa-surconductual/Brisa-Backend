import { Injectable } from '@nestjs/common';
import {
  HistorialNotificacionesRepository,
  type PaginaHistorial,
} from '../../domain/repositories/historial-notificaciones.repository';

/** Lista solo los avisos del usuario de la sesión; no recibe otro identificador. */
@Injectable()
export class ConsultarHistorialPropioUseCase {
  constructor(private readonly historial: HistorialNotificacionesRepository) {}

  execute(
    idUsuarioSesion: string,
    limit: number,
    offset: number,
  ): Promise<PaginaHistorial> {
    return this.historial.listarDeUsuario(idUsuarioSesion, limit, offset);
  }
}
