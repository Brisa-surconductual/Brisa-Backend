import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  EVENTO_VARIABLE_REGISTRADA,
  type EventoVariableRegistrada,
} from '../../../chat/application/ports/evento-variable-registrada';
import { ConsolidarSesionChatUseCase } from '../../application/use-cases/consolidar-sesion-chat.use-case';

@Injectable()
export class VariableRegistradaListener {
  constructor(private readonly consolidar: ConsolidarSesionChatUseCase) {}

  @OnEvent(EVENTO_VARIABLE_REGISTRADA, { suppressErrors: false })
  async recibir(evento: EventoVariableRegistrada): Promise<void> {
    await this.consolidar.execute({
      origen: 'RESPUESTA',
      id_evento: evento.id_evento,
      id_usuario: evento.id_usuario,
      id_sesion: evento.id_sesion,
    });
  }
}
