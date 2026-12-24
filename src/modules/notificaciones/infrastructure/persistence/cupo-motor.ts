import type { Prisma } from '@prisma/client';
import type { ResumenCupoMotor } from '../../domain/motor-envio.types';

/** Ajusta el cupo reservado cuando baja el límite; conserva las prioridades. */
export async function resumenCupoEn(
  tx: Prisma.TransactionClient,
  idUsuario: string,
  desde: Date,
  hasta: Date,
  excluir: string,
  limite: number,
): Promise<ResumenCupoMotor> {
  await tx.$executeRaw`
    WITH entregas AS (
      SELECT count(*)::int cantidad FROM notificaciones.historial h
      LEFT JOIN notificaciones.envios_push e USING(id_notificacion)
      WHERE h.id_usuario=${idUsuario}::uuid AND h.rol_destinatario='ESTUDIANTE'
        AND (CASE WHEN h.estado_entrega='ENTREGADA' THEN h.entregado_en WHEN e.estado='ENTREGADA' THEN e.entregado_en END)>=${desde}::timestamptz
        AND (CASE WHEN h.estado_entrega='ENTREGADA' THEN h.entregado_en WHEN e.estado='ENTREGADA' THEN e.entregado_en END)<${hasta}::timestamptz
    ), orden AS (
      SELECT m.id_notificacion, row_number() OVER(ORDER BY m.prioridad,m.creado_en,m.id_notificacion) posicion
      FROM notificaciones.motor_envios m JOIN notificaciones.historial h USING(id_notificacion)
      LEFT JOIN notificaciones.envios_push e USING(id_notificacion)
      WHERE m.id_usuario=${idUsuario}::uuid AND h.estado_entrega='PENDIENTE'
        AND (e.estado IS NULL OR e.estado IN ('PENDIENTE','EN_PROCESO'))
        AND m.reservado_en>=${desde}::timestamptz AND m.reservado_en<${hasta}::timestamptz
    ) UPDATE notificaciones.motor_envios m SET reservado_en=NULL FROM orden o, entregas a
      WHERE m.id_notificacion=o.id_notificacion AND o.posicion>GREATEST(${limite}::int-a.cantidad,0)`;
  const [f] = await tx.$queryRaw<{ cantidad: number; ultima: Date | null }[]>`
      WITH estados AS (
        SELECT h.id_notificacion,h.estado_entrega,m.reservado_en,e.estado AS estado_push,
          CASE WHEN h.estado_entrega='ENTREGADA' THEN h.entregado_en WHEN e.estado='ENTREGADA' THEN e.entregado_en END AS entrega
        FROM notificaciones.historial h LEFT JOIN notificaciones.motor_envios m USING(id_notificacion)
        LEFT JOIN notificaciones.envios_push e USING(id_notificacion)
        WHERE h.id_usuario=${idUsuario}::uuid AND h.rol_destinatario='ESTUDIANTE'
      ) SELECT (count(*) FILTER(WHERE entrega >= ${desde}::timestamptz AND entrega < ${hasta}::timestamptz)
        + count(*) FILTER(WHERE id_notificacion<>${excluir}::uuid AND estado_entrega='PENDIENTE'
          AND (estado_push IS NULL OR estado_push IN ('PENDIENTE','EN_PROCESO'))
          AND reservado_en>=${desde}::timestamptz AND reservado_en<${hasta}::timestamptz))::int AS cantidad,
        MAX(entrega) AS ultima FROM estados`;
  return { cantidad: f.cantidad, ultimaEntrega: f.ultima };
}
