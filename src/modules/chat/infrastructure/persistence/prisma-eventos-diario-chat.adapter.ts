import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  EventosDiarioChatPort,
  type OcurrenciaDiarioChat,
} from '../../application/ports/eventos-diario-chat.port';

@Injectable()
export class PrismaEventosDiarioChatAdapter implements EventosDiarioChatPort {
  constructor(private readonly prisma: PrismaService) {}

  async ultimoConsumoReportado(
    idUsuario: string,
    hasta: Date,
  ): Promise<OcurrenciaDiarioChat | null> {
    // La fecha del servidor permite detectar también respuestas que llegaron tarde.
    const [consumo] = await this.prisma.$queryRaw<OcurrenciaDiarioChat[]>`
      SELECT id_interaccion AS clave, fecha_registro AS fecha
      FROM chat.v_consumos_reportados_diario
      WHERE id_usuario = ${idUsuario}::uuid
        AND fecha_registro <= ${hasta}::timestamptz
      ORDER BY fecha_registro DESC, id_interaccion DESC
      LIMIT 1
    `;
    return consumo ?? null;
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
