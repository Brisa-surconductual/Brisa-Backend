import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  EVENTO_SOS_ACTIVADO,
  type EventoSosActivado,
} from '../../../chat/application/ports/evento-sos-activado';
import { ConsolidarSesionChatUseCase } from '../../application/use-cases/consolidar-sesion-chat.use-case';

@Injectable()
export class SosActivadoListener {
  constructor(private readonly consolidar: ConsolidarSesionChatUseCase) {}

  @OnEvent(EVENTO_SOS_ACTIVADO, { suppressErrors: false })
  async recibir(evento: EventoSosActivado): Promise<void> {
    await this.consolidar.execute({
      origen: 'SOS',
      id_evento: evento.id_evento,
      id_usuario: evento.id_usuario,
      id_sesion: evento.id_sesion_sos,
      timestamp: evento.timestamp_craving,
      nivel_craving_reportado: evento.nivel_craving_reportado,
    });
  }
}
