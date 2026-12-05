import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  EventosDiarioChatPort,
  type OcurrenciaDiarioChat,
} from '../../application/ports/eventos-diario-chat.port';

@Injectable()
export class PrismaEventosDiarioChatAdapter implements EventosDiarioChatPort {
  constructor(private readonly prisma: PrismaService) {}

  ultimoConsumoReportado(): Promise<OcurrenciaDiarioChat | null> {
    // El puerto queda disponible para la señal explícita de consumo de M-03.
    return Promise.resolve(null);
  }

  async ultimaSesionCompletada(
    idUsuario: string,
    hasta: Date,
  ): Promise<OcurrenciaDiarioChat | null> {
    const evento = await this.prisma.eventos_seguimiento.findFirst({
      where: {
        id_usuario: idUsuario,
        tipo_evento: 'CHAT_SESION_FINALIZADA',
        timestamp: { lte: hasta },
      },
      orderBy: [{ timestamp: 'desc' }, { id_evento: 'desc' }],
      select: { id_sesion: true, timestamp: true },
    });
    return evento ? { clave: evento.id_sesion, fecha: evento.timestamp } : null;
  }
}
