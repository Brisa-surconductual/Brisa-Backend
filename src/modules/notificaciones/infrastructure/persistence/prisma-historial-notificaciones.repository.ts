import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type {
  NotificacionHistorial,
  NuevaNotificacionHistorial,
} from '../../domain/entities/notificacion-historial.entity';
import { HistorialDatosInvalidosException } from '../../domain/exceptions/historial-datos-invalidos.exception';
import { TransicionEstadoNotificacionInvalidaException } from '../../domain/exceptions/transicion-estado-notificacion-invalida.exception';
import {
  HistorialNotificacionesRepository,
  PersistenciaHistorialNoDisponibleException,
  type AvisoSinCerrar,
  type CambioEstadoNotificacion,
  type PaginaHistorial,
} from '../../domain/repositories/historial-notificaciones.repository';
import {
  aNotificacionHistorial,
  COLUMNAS_HISTORIAL,
  type FilaHistorial,
} from '../mappers/historial-notificacion.mapper';
import type { CausaEnvioPush, EstadoEnvioPush } from '../../domain/push.types';

function codigoSql(error: unknown): unknown {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2010'
  )
    return undefined;
  const detalle = error.meta?.driverAdapterError as
    { cause?: { originalCode?: unknown } } | undefined;
  return detalle?.cause?.originalCode ?? error.meta?.code;
}

@Injectable()
export class PrismaHistorialNotificacionesRepository implements HistorialNotificacionesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Traduce el SQLSTATE de los triggers y restricciones; lo demás es indisponibilidad. */
  private traducir(error: unknown): Error {
    if (error instanceof PersistenciaHistorialNoDisponibleException)
      return error;
    const codigo = codigoSql(error);
    if (codigo === 'NT409')
      return new TransicionEstadoNotificacionInvalidaException(
        'actual',
        'solicitado',
        error,
      );
    if (codigo === 'NT422' || codigo === '23503' || codigo === '23514')
      return new HistorialDatosInvalidosException(
        'La notificación incumple una regla del historial.',
        error,
      );
    return new PersistenciaHistorialNoDisponibleException(error);
  }

  async registrar(
    n: NuevaNotificacionHistorial,
  ): Promise<{ creada: boolean; notificacion: NotificacionHistorial }> {
    try {
      const insertadas = await this.prisma.$queryRawUnsafe<FilaHistorial[]>(
        `INSERT INTO notificaciones.historial
           (id_notificacion, id_usuario, rol_destinatario, tipo_mensaje, id_mensaje,
            texto, evento, id_evento, destino, estado_entrega, causa)
         VALUES ($1::uuid, $2::uuid, $3::usuario.rol_enum,
                 $4::notificaciones.tipo_notificacion_enum, $5::uuid, $6, $7, $8, $9,
                 $10::notificaciones.estado_entrega_enum, $11)
         ON CONFLICT DO NOTHING
         RETURNING ${COLUMNAS_HISTORIAL}`,
        n.idNotificacion,
        n.idUsuario,
        n.rolDestinatario,
        n.tipoMensaje,
        n.idMensaje,
        n.texto,
        n.evento,
        n.idEvento,
        n.destino,
        n.estadoEntrega,
        n.causa,
      );
      if (insertadas.length > 0)
        return {
          creada: true,
          notificacion: aNotificacionHistorial(insertadas[0]),
        };

      const existentes = await this.prisma.$queryRawUnsafe<FilaHistorial[]>(
        `SELECT ${COLUMNAS_HISTORIAL} FROM notificaciones.historial
          WHERE id_usuario = $1::uuid
            AND ((evento = $2 AND id_evento = $3) OR id_notificacion = $4::uuid)
          LIMIT 1`,
        n.idUsuario,
        n.evento,
        n.idEvento,
        n.idNotificacion,
      );
      // Sin fila propia el conflicto vino de otro usuario: no se expone, se trata como fallo.
      if (existentes.length === 0)
        throw new PersistenciaHistorialNoDisponibleException(
          new Error('El registro no se insertó ni existe para el usuario.'),
        );
      return {
        creada: false,
        notificacion: aNotificacionHistorial(existentes[0]),
      };
    } catch (error: unknown) {
      throw this.traducir(error);
    }
  }

  async buscarPorId(
    idNotificacion: string,
  ): Promise<NotificacionHistorial | null> {
    try {
      const filas = await this.prisma.$queryRawUnsafe<FilaHistorial[]>(
        `SELECT ${COLUMNAS_HISTORIAL} FROM notificaciones.historial
          WHERE id_notificacion = $1::uuid`,
        idNotificacion,
      );
      return filas.length > 0 ? aNotificacionHistorial(filas[0]) : null;
    } catch (error: unknown) {
      throw this.traducir(error);
    }
  }

  async listarAvisosSinCerrar(
    minutosSinEnvio: number,
    limite: number,
  ): Promise<AvisoSinCerrar[]> {
    try {
      const filas = await this.prisma.$queryRaw<
        {
          id_notificacion: string;
          estado_historial: AvisoSinCerrar['estadoEntrega'];
          estado_envio: EstadoEnvioPush | null;
          causa_envio: CausaEnvioPush | null;
          entregado_en: Date | null;
        }[]
      >`
        SELECT h.id_notificacion, h.estado_entrega::text AS estado_historial,
               e.estado::text AS estado_envio, e.causa AS causa_envio, e.entregado_en
          FROM notificaciones.historial h
          LEFT JOIN notificaciones.envios_push e USING (id_notificacion)
         WHERE h.tipo_mensaje = 'NUEVO_ESTUDIANTE'::notificaciones.tipo_notificacion_enum
           AND h.destino = 'PARTICIPANTES'
           AND h.estado_entrega IN ('GENERADA', 'PENDIENTE')
           AND CASE WHEN e.id_envio IS NULL
                 THEN h.creado_en <= now() - make_interval(mins => ${minutosSinEnvio}::int)
                 ELSE e.estado NOT IN ('PENDIENTE', 'EN_PROCESO')
               END
         ORDER BY h.creado_en
         LIMIT ${limite}::int`;
      return filas.map((f) => ({
        idNotificacion: f.id_notificacion,
        estadoEntrega: f.estado_historial,
        envio: f.estado_envio && {
          estado: f.estado_envio,
          causa: f.causa_envio,
          entregadoEn: f.entregado_en,
        },
      }));
    } catch (error: unknown) {
      throw this.traducir(error);
    }
  }

  async guardarEstado(c: CambioEstadoNotificacion): Promise<boolean> {
    try {
      const filas = await this.prisma.$executeRaw`
        UPDATE notificaciones.historial SET
          estado_entrega = ${c.estado}::notificaciones.estado_entrega_enum,
          causa = ${c.causa},
          entregado_en = ${c.entregadoEn}
        WHERE id_notificacion = ${c.idNotificacion}::uuid
          AND estado_entrega = ${c.estadoEsperado}::notificaciones.estado_entrega_enum`;
      return filas === 1;
    } catch (error: unknown) {
      throw this.traducir(error);
    }
  }

  async marcarLeida(
    idUsuario: string,
    idNotificacion: string,
    ahora: Date,
  ): Promise<NotificacionHistorial | null> {
    try {
      // Solo la primera lectura escribe; el filtro por usuario es parte de la condición.
      const marcadas = await this.prisma.$queryRawUnsafe<FilaHistorial[]>(
        `UPDATE notificaciones.historial SET leida_en = $3
          WHERE id_notificacion = $1::uuid AND id_usuario = $2::uuid AND leida_en IS NULL
          RETURNING ${COLUMNAS_HISTORIAL}`,
        idNotificacion,
        idUsuario,
        ahora,
      );
      if (marcadas.length > 0) return aNotificacionHistorial(marcadas[0]);

      const existentes = await this.prisma.$queryRawUnsafe<FilaHistorial[]>(
        `SELECT ${COLUMNAS_HISTORIAL} FROM notificaciones.historial
          WHERE id_notificacion = $1::uuid AND id_usuario = $2::uuid`,
        idNotificacion,
        idUsuario,
      );
      return existentes.length > 0
        ? aNotificacionHistorial(existentes[0])
        : null;
    } catch (error: unknown) {
      throw this.traducir(error);
    }
  }

  async listarDeUsuario(
    idUsuario: string,
    limit: number,
    offset: number,
  ): Promise<PaginaHistorial> {
    try {
      const [filas, conteo] = await this.prisma.$transaction([
        this.prisma.$queryRawUnsafe<FilaHistorial[]>(
          `SELECT ${COLUMNAS_HISTORIAL} FROM notificaciones.historial
            WHERE id_usuario = $1::uuid
            ORDER BY creado_en DESC, id_notificacion DESC
            LIMIT $2 OFFSET $3`,
          idUsuario,
          limit,
          offset,
        ),
        this.prisma.$queryRawUnsafe<{ total: bigint }[]>(
          `SELECT count(*) AS total FROM notificaciones.historial WHERE id_usuario = $1::uuid`,
          idUsuario,
        ),
      ]);
      return {
        items: filas.map(aNotificacionHistorial),
        total: Number(conteo[0].total),
      };
    } catch (error: unknown) {
      throw this.traducir(error);
    }
  }
}
