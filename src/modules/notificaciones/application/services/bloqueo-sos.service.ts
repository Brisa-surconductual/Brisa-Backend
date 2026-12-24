import { Injectable, Logger } from '@nestjs/common';
import { EstadoSosPort } from '../../../chat/application/ports/estado-sos.port';
import { bloqueadoPorSos } from '../../domain/policies/bloqueo-sos.policy';
import { GestionarParametrosNotificacionUseCase } from '../use-cases/gestionar-parametros-notificacion.use-case';

@Injectable()
export class BloqueoSosService {
  private readonly logger = new Logger(BloqueoSosService.name);

  constructor(
    private readonly chat: EstadoSosPort,
    private readonly parametros: GestionarParametrosNotificacionUseCase,
  ) {}

  async bloqueado(idUsuario: string): Promise<boolean> {
    try {
      const estado = await this.chat.consultar({ id_usuario: idUsuario });
      if (estado.en_curso === false) return false;
      return bloqueadoPorSos(estado, await this.parametros.maximoBloqueoSos());
    } catch {
      this.logger.warn(
        'No se pudo verificar el estado SOS; la notificación permanece pendiente.',
      );
      return true;
    }
  }
}
