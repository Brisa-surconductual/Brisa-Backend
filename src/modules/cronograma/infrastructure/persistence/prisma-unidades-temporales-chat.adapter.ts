import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  UnidadesTemporalesChatPort,
  type UnidadTemporalChat,
  type UnidadUsuarioChat,
} from '../../application/ports/unidades-temporales-chat.port';

@Injectable()
export class PrismaUnidadesTemporalesChatAdapter implements UnidadesTemporalesChatPort {
  constructor(private readonly prisma: PrismaService) {}

  async buscar(idUnidadTemporal: string): Promise<UnidadTemporalChat | null> {
    const [fila] = await this.prisma.$queryRaw<
      { dias: number; es_primera: boolean }[]
    >`
      SELECT (u.fecha_fin - u.fecha_inicio + 1)::int AS dias,
             NOT EXISTS (
               SELECT 1 FROM cronograma.unidades_temporales anterior
               WHERE anterior.id_cronograma = u.id_cronograma
                 AND anterior.fecha_inicio < u.fecha_inicio
             ) AS es_primera
      FROM cronograma.unidades_temporales u
      WHERE u.id_unidad_temporal = ${idUnidadTemporal}::uuid`;
    return fila === undefined
      ? null
      : { idUnidadTemporal, dias: fila.dias, esPrimera: fila.es_primera };
  }

  async contenidosDelChat(
    idUnidadTemporal: string,
  ): Promise<ReadonlySet<string>> {
    const filas = await this.prisma.contenidos_cronograma.findMany({
      where: {
        id_unidad_temporal: idUnidadTemporal,
        contenidos: {
          recursos_contenido: {
            some: {
              recursos_modulos_destino: {
                some: {
                  modulos_sistema: { codigo_modulo: 'CHAT', activo: true },
                },
              },
            },
          },
        },
      },
      select: { id_contenido: true },
    });
    return new Set(filas.map((fila) => fila.id_contenido));
  }

  async unidadesDelUsuario(idUsuario: string): Promise<UnidadUsuarioChat[]> {
    const filas = await this.prisma.$queryRaw<
      {
        id_unidad_temporal: string;
        nombre_unidad: string;
        orden_unidad: number;
        fecha_apertura: Date;
      }[]
    >`
      SELECT u.id_unidad_temporal::text AS id_unidad_temporal,
             u.nombre_unidad, u.orden_unidad, apertura.fecha_apertura
      FROM cronograma.cronogramas_usuario a
      JOIN cronograma.unidades_temporales u ON u.id_cronograma = a.id_cronograma
      CROSS JOIN LATERAL (
        SELECT cronograma.fn_apertura_dia_unidad_usuario(
          a.id_usuario, u.id_unidad_temporal, 1) AS fecha_apertura
      ) apertura
      WHERE a.id_usuario = ${idUsuario}::uuid
        AND apertura.fecha_apertura IS NOT NULL
      ORDER BY u.fecha_inicio`;
    return filas.map((fila) => ({
      idUnidadTemporal: fila.id_unidad_temporal,
      nombre: fila.nombre_unidad,
      orden: fila.orden_unidad,
      fechaApertura: fila.fecha_apertura,
    }));
  }

  async aperturaDia(
    idUsuario: string,
    idUnidadTemporal: string,
    dia: number,
  ): Promise<Date | null> {
    const [fila] = await this.prisma.$queryRaw<{ apertura: Date | null }[]>`
      SELECT cronograma.fn_apertura_dia_unidad_usuario(
        ${idUsuario}::uuid, ${idUnidadTemporal}::uuid, ${dia}::int) AS apertura`;
    return fila?.apertura ?? null;
  }
}
