import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { CAUSA_SERVICIO_PUSH_NO_DISPONIBLE } from '../../domain/enums/causa-notificacion.enum';
import {
  type LecturaMetricasNotificaciones,
  MetricasNotificacionesNoDisponiblesException,
  MetricasNotificacionesRepository,
} from '../../domain/repositories/metricas-notificaciones.repository';

type Cola = Pick<
  LecturaMetricasNotificaciones,
  'colaDegradada' | 'pendientes' | 'antiguedadEnEsperaSegundos'
>;
type Resumen = Pick<
  LecturaMetricasNotificaciones,
  'permanenciaEntregadasSegundos' | 'expiradas' | 'finalizadas'
>;

@Injectable()
export class PrismaMetricasNotificacionesRepository implements MetricasNotificacionesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async leer(): Promise<LecturaMetricasNotificaciones> {
    try {
      const [[cola], [resumen]] = await Promise.all([
        this.leerCola(),
        this.leerResumen(),
      ]);
      return { ...cola, ...resumen };
    } catch (error) {
      throw new MetricasNotificacionesNoDisponiblesException(error);
    }
  }

  /**
   * Una fila por notificación en espera. Las del historial (motor y avisos al
   * equipo) y, aparte, los envíos que no tienen historial. El motor anota en el
   * historial por qué espera; los demás solo lo dejan ver en su envío.
   * Sin límite de fecha: una cola atascada debe seguir viéndose, aunque el
   * historial se recorra completo (no hay índice por estado_entrega).
   */
  private leerCola(): Promise<Cola[]> {
    return this.prisma.$queryRaw<Cola[]>`
      WITH reintentos AS (
        SELECT id_notificacion, creado_en, intentos>0 AND causa IS NULL AS fallo_push
        FROM notificaciones.envios_push
        WHERE estado IN ('PENDIENTE','EN_PROCESO')
      ), en_espera AS (
        SELECT h.creado_en,
          h.causa=${CAUSA_SERVICIO_PUSH_NO_DISPONIBLE} OR (r.fallo_push AND NOT EXISTS (
            SELECT 1 FROM notificaciones.motor_envios m WHERE m.id_notificacion=h.id_notificacion
          )) AS degradada
        FROM notificaciones.historial h
        LEFT JOIN reintentos r USING (id_notificacion)
        WHERE h.estado_entrega='PENDIENTE'
        UNION ALL
        SELECT r.creado_en, r.fallo_push
        FROM reintentos r
        WHERE NOT EXISTS (
          SELECT 1 FROM notificaciones.historial h WHERE h.id_notificacion=r.id_notificacion
        )
      )
      SELECT (count(*) FILTER (WHERE degradada))::int AS "colaDegradada",
        count(*)::int AS "pendientes",
        (avg(GREATEST(0, extract(epoch FROM now()-creado_en))) FILTER (WHERE degradada))::float8 AS "antiguedadEnEsperaSegundos"
      FROM en_espera`;
  }

  private leerResumen(): Promise<Resumen[]> {
    return this.prisma.$queryRaw<Resumen[]>`
      SELECT
        (avg(GREATEST(0, extract(epoch FROM entregado_en-creado_en)))
          FILTER (WHERE estado_entrega='ENTREGADA' AND entregado_en>=now()-interval '24 hours'))::float8
          AS "permanenciaEntregadasSegundos",
        (count(*) FILTER (WHERE creado_en>=now()-interval '24 hours' AND estado_entrega='EXPIRADA'))::int
          AS "expiradas",
        (count(*) FILTER (WHERE creado_en>=now()-interval '24 hours'
          AND estado_entrega NOT IN ('GENERADA','PENDIENTE')))::int AS "finalizadas"
      FROM notificaciones.historial
      WHERE creado_en>=now()-interval '24 hours'
        OR (estado_entrega='ENTREGADA' AND entregado_en>=now()-interval '24 hours')`;
  }
}
