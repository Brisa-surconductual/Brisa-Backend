import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { TipoMensaje } from '../../domain/mensajes.types';
import type { SegmentoFranja } from '../../domain/parametros.types';
import {
  SeleccionMensajesRepository,
  type MensajeCandidato,
} from '../../domain/repositories/seleccion-mensajes.repository';

@Injectable()
export class PrismaSeleccionMensajesRepository implements SeleccionMensajesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async candidatos(
    tipo: TipoMensaje,
    momento: SegmentoFranja,
    finDeSemana: boolean,
  ): Promise<MensajeCandidato[]> {
    const momentos = finDeSemana ? [momento, 'FIN_DE_SEMANA'] : [momento];
    return this.prisma.$queryRaw<MensajeCandidato[]>`
      SELECT id_mensaje AS "idMensaje", contenido AS texto,
        CASE WHEN ${momento}::notificaciones.momento_entrega_enum = ANY(momentos)
          THEN ${momento}::text ELSE 'FIN_DE_SEMANA' END AS momento
      FROM notificaciones.mensajes_notificacion
      WHERE tipo = ${tipo}::notificaciones.tipo_mensaje_enum
        AND estado = 'ACTIVO'
        AND validado_en IS NOT NULL
        AND momentos && ${momentos}::text[]::notificaciones.momento_entrega_enum[]
      ORDER BY id_mensaje`;
  }

  async entregadosEntre(
    idUsuario: string,
    desde: Date,
    hasta: Date,
  ): Promise<string[]> {
    const filas = await this.prisma.$queryRaw<{ id_mensaje: string }[]>`
      SELECT DISTINCT id_mensaje FROM notificaciones.historial
      WHERE id_usuario = ${idUsuario}::uuid
        AND estado_entrega = 'ENTREGADA'
        AND id_mensaje IS NOT NULL
        AND entregado_en >= ${desde}::timestamptz
        AND entregado_en < ${hasta}::timestamptz`;
    return filas.map(({ id_mensaje }) => id_mensaje);
  }
}
