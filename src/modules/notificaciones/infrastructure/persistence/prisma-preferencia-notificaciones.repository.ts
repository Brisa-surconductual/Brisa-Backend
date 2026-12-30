import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type {
  PreferenciaNotificaciones,
  ResultadoCambioPreferencia,
} from '../../domain/entities/preferencia-notificaciones.entity';
import { CAUSA_OPT_OUT_ACTIVO } from '../../domain/enums/causa-notificacion.enum';
import { OptOutNotificacionesRepository } from '../../domain/repositories/opt-out-notificaciones.repository';
import {
  PersistenciaPreferenciaNoDisponibleException,
  PreferenciaNotificacionesRepository,
} from '../../domain/repositories/preferencia-notificaciones.repository';

interface FilaPreferencia {
  activas: boolean;
  actualizado_en: Date;
}

@Injectable()
export class PrismaPreferenciaNotificacionesRepository
  implements PreferenciaNotificacionesRepository, OptOutNotificacionesRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async obtener(idUsuario: string): Promise<PreferenciaNotificaciones> {
    try {
      const filas = await this.prisma.$queryRaw<FilaPreferencia[]>`
        SELECT activas, actualizado_en FROM notificaciones.preferencias_usuario
         WHERE id_usuario = ${idUsuario}::uuid`;
      return aPreferencia(filas[0]);
    } catch (error: unknown) {
      throw new PersistenciaPreferenciaNoDisponibleException(error);
    }
  }

  async cambiar(
    idUsuario: string,
    activas: boolean,
  ): Promise<ResultadoCambioPreferencia> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT notificaciones.fn_bloquear_entrega_motor(${idUsuario}::uuid)`;
          // Solo se escribe si el valor cambia; la fila queda bloqueada hasta el final.
          const cambiadas = activas
            ? await tx.$queryRaw<FilaPreferencia[]>`
              UPDATE notificaciones.preferencias_usuario
                 SET activas = true, actualizado_en = clock_timestamp()
               WHERE id_usuario = ${idUsuario}::uuid AND activas = false
              RETURNING activas, actualizado_en`
            : await tx.$queryRaw<FilaPreferencia[]>`
              INSERT INTO notificaciones.preferencias_usuario (id_usuario, activas)
              VALUES (${idUsuario}::uuid, false)
              ON CONFLICT (id_usuario) DO UPDATE
                 SET activas = false, actualizado_en = clock_timestamp()
               WHERE notificaciones.preferencias_usuario.activas = true
              RETURNING activas, actualizado_en`;

          if (cambiadas.length === 0) {
            const vigentes = await tx.$queryRaw<FilaPreferencia[]>`
            SELECT activas, actualizado_en FROM notificaciones.preferencias_usuario
             WHERE id_usuario = ${idUsuario}::uuid`;
            return { ...aPreferencia(vigentes[0]), canceladas: 0 };
          }

          const canceladas = activas
            ? 0
            : await cancelarPendientes(tx, idUsuario);
          await tx.$executeRaw`
          INSERT INTO notificaciones.preferencias_historial
            (id_usuario, activas, canceladas, cambiado_en)
          VALUES (${idUsuario}::uuid, ${activas}, ${canceladas}, ${cambiadas[0].actualizado_en})`;
          return { ...aPreferencia(cambiadas[0]), canceladas };
        },
        { timeout: 30000, maxWait: 15000 },
      );
    } catch (error: unknown) {
      throw new PersistenciaPreferenciaNoDisponibleException(error);
    }
  }

  async desactivadas(idsUsuario: string[]): Promise<Set<string>> {
    if (idsUsuario.length === 0) return new Set();
    try {
      const filas = await this.prisma.$queryRaw<{ id_usuario: string }[]>`
        SELECT id_usuario::text AS id_usuario
          FROM notificaciones.preferencias_usuario
         WHERE activas = false AND id_usuario = ANY(${idsUsuario}::uuid[])`;
      return new Set(filas.map((f) => f.id_usuario));
    } catch (error: unknown) {
      throw new PersistenciaPreferenciaNoDisponibleException(error);
    }
  }
}

function aPreferencia(fila?: FilaPreferencia): PreferenciaNotificaciones {
  return fila
    ? { activas: fila.activas, actualizadoEn: fila.actualizado_en }
    : { activas: true, actualizadoEn: null };
}

type Transaccion = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/**
 * Cancela lo generado o pendiente en el historial (RF-95) y lo que sigue en
 * cola (RF-94). Un envío que ya tiene fila en el historial cuenta una sola vez.
 * Lo que está en camino (EN_PROCESO con despacho iniciado) no se cancela: su
 * resultado se guarda al responder el proveedor o al darse por abandonado.
 */
async function cancelarPendientes(
  tx: Transaccion,
  idUsuario: string,
): Promise<number> {
  await tx.$executeRaw`UPDATE notificaciones.historial h SET estado_entrega='ENTREGADA',causa=NULL,entregado_en=e.entregado_en FROM notificaciones.envios_push e WHERE h.id_notificacion=e.id_notificacion AND h.id_usuario=${idUsuario}::uuid AND h.estado_entrega='PENDIENTE' AND e.estado='ENTREGADA'`;
  const filas = await tx.$queryRaw<{ canceladas: bigint }[]>`
    WITH h AS (
      UPDATE notificaciones.historial h
         SET estado_entrega = 'CANCELADA'::notificaciones.estado_entrega_enum,
             causa = ${CAUSA_OPT_OUT_ACTIVO}
       WHERE id_usuario = ${idUsuario}::uuid
         AND estado_entrega IN ('GENERADA', 'PENDIENTE')
         AND NOT EXISTS (SELECT 1 FROM notificaciones.envios_push e
                          WHERE e.id_notificacion = h.id_notificacion
                            AND e.estado = 'EN_PROCESO' AND e.despacho_iniciado_en IS NOT NULL)
      RETURNING id_notificacion
    ), e AS (
      UPDATE notificaciones.envios_push
         SET estado = 'CANCELADA'::notificaciones.estado_envio_push_enum,
             causa = ${CAUSA_OPT_OUT_ACTIVO}
       WHERE id_usuario = ${idUsuario}::uuid
         AND (estado = 'PENDIENTE' OR (estado = 'EN_PROCESO' AND despacho_iniciado_en IS NULL))
      RETURNING id_notificacion
    )
    SELECT (SELECT count(*) FROM h)
         + (SELECT count(*) FROM e WHERE id_notificacion NOT IN (SELECT id_notificacion FROM h))
           AS canceladas`;
  return Number(filas[0].canceladas);
}
