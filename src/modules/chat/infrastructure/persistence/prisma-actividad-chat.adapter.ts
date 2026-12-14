import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { ActividadChatPort } from '../../application/ports/actividad-chat.port';

@Injectable()
export class PrismaActividadChatAdapter implements ActividadChatPort {
  constructor(private readonly prisma: PrismaService) {}

  async ultimaInteraccion(
    idUsuario: string,
    hasta: Date,
  ): Promise<Date | null> {
    const [fila] = await this.prisma.$queryRaw<{ ultima: Date | null }[]>`
      SELECT max(CASE WHEN fecha_ultima_interaccion <= ${hasta} THEN
          GREATEST(fecha_inicio, fecha_ultima_interaccion) ELSE fecha_inicio END) AS ultima
      FROM chat.sesiones WHERE id_usuario = ${idUsuario}::uuid AND fecha_inicio <= ${hasta}`;
    return fila.ultima;
  }
}
