import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  EVENTO_SESION_FINALIZADA,
  type EventoSesionFinalizada,
} from '../../../chat/application/ports/evento-sesion-finalizada';
import { ConsolidarSesionChatUseCase } from '../../application/use-cases/consolidar-sesion-chat.use-case';

@Injectable()
export class SesionFinalizadaListener {
  constructor(private readonly consolidar: ConsolidarSesionChatUseCase) {}

  @OnEvent(EVENTO_SESION_FINALIZADA, { suppressErrors: false })
  async recibir(evento: EventoSesionFinalizada): Promise<void> {
    await this.consolidar.execute({
      origen: 'CIERRE_SESION',
      id_evento: evento.id_evento,
      id_usuario: evento.id_usuario,
      id_sesion: evento.id_sesion,
      timestamp: evento.timestamp,
    });
  }
}
