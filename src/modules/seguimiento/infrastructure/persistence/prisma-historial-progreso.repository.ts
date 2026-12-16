import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  HistorialNoDisponibleException,
  HistorialProgresoRepository,
} from '../../application/ports/historial-progreso.repository';
import type { UnidadHistorica } from '../../domain/historico/historico-indicador';

@Injectable()
export class PrismaHistorialProgresoRepository implements HistorialProgresoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async leer(
    idUsuario: string,
    idsAbiertas: readonly string[],
  ): Promise<UnidadHistorica[]> {
    try {
      // Una unidad cerrada solo admite la adherencia y tendencia DEFINITIVAS,
      // igual que `seguimiento.v_historial_progreso`.
      return await this.prisma.$queryRaw<UnidadHistorica[]>`
        WITH unidades AS (
          SELECT c.id_unidad_temporal, c.orden_unidad, c.racha_al_cierre,
                 c.sin_participacion, true AS cerrada
          FROM seguimiento.cierres_unidad c
          WHERE c.id_usuario = ${idUsuario}::uuid
          UNION ALL
          SELECT ut.id_unidad_temporal, ut.orden_unidad, NULL, false, false
          FROM cronograma.unidades_temporales ut
          WHERE ut.id_unidad_temporal = ANY(${[...idsAbiertas]}::uuid[])
            AND NOT EXISTS (
              SELECT 1 FROM seguimiento.cierres_unidad c
              WHERE c.id_usuario = ${idUsuario}::uuid
                AND c.id_unidad_temporal = ut.id_unidad_temporal)
        )
        SELECT u.id_unidad_temporal::text AS id_unidad_temporal, u.orden_unidad,
          ut.nombre_unidad,
          COALESCE(e.fecha_inicio_efectiva, ut.fecha_inicio)::text AS inicio,
          COALESCE(e.fecha_fin_efectiva, ut.fecha_fin)::text AS fin,
          u.cerrada, u.sin_participacion, u.racha_al_cierre,
          e.id_unidad_temporal IS NOT NULL AS cronograma_vigente,
          p.puntaje::float8 AS puntaje,
          COALESCE(n.causa, p.causa)::text AS causa_puntaje,
          n.nivel::text AS nivel,
          t.tendencia::text AS tendencia,
          a.indice::float8 AS adherencia, a.causa_indice::text AS causa_adherencia,
          f.promedio::float8 AS frecuencia, f.causa::text AS causa_frecuencia,
          cr.promedio::float8 AS craving, cr.causa_promedio::text AS causa_craving,
          emocion.distribucion,
          COALESCE(d.estado_predominante, '{}'::text[]) AS estados_predominantes,
          d.causa_predominante::text AS causa_emocional,
          alertas.items AS alertas
        FROM unidades u
        JOIN cronograma.unidades_temporales ut ON ut.id_unidad_temporal = u.id_unidad_temporal
        LEFT JOIN LATERAL cronograma.fn_unidades_efectivas_usuario(${idUsuario}::uuid) e
          ON e.id_unidad_temporal = u.id_unidad_temporal
        LEFT JOIN seguimiento.puntajes_progreso p
          ON p.id_usuario = ${idUsuario}::uuid AND p.id_unidad_temporal = u.id_unidad_temporal
        LEFT JOIN seguimiento.niveles_progreso n
          ON n.id_usuario = ${idUsuario}::uuid AND n.id_unidad_temporal = u.id_unidad_temporal
        LEFT JOIN seguimiento.tendencias_consumo t
          ON t.id_usuario = ${idUsuario}::uuid AND t.id_unidad_temporal = u.id_unidad_temporal
          AND (NOT u.cerrada OR t.tipo_valor = 'DEFINITIVO')
        LEFT JOIN seguimiento.adherencia_global a
          ON a.id_usuario = ${idUsuario}::uuid AND a.id_unidad_temporal = u.id_unidad_temporal
          AND (NOT u.cerrada OR a.tipo_valor = 'DEFINITIVO')
        LEFT JOIN seguimiento.frecuencias_unidad f
          ON f.id_usuario = ${idUsuario}::uuid AND f.id_unidad_temporal = u.id_unidad_temporal
        LEFT JOIN seguimiento.craving_unidad cr
          ON cr.id_usuario = ${idUsuario}::uuid AND cr.id_unidad_temporal = u.id_unidad_temporal
        LEFT JOIN seguimiento.distribuciones_emocionales d
          ON d.id_usuario = ${idUsuario}::uuid
          AND d.periodo_agrupacion = 'POR_UNIDAD_CRONOGRAMA'
          AND d.periodo_referencia = u.id_unidad_temporal::text
        CROSS JOIN LATERAL (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
              'codigo', x.categoria, 'etiqueta', COALESCE(cat.etiqueta, x.categoria),
              'porcentaje', x.porcentaje) ORDER BY x.porcentaje DESC, x.categoria), '[]') AS distribucion
          FROM jsonb_to_recordset(COALESCE(d.distribucion, '[]'::jsonb))
            AS x(categoria text, porcentaje float8)
          LEFT JOIN LATERAL (
            SELECT c.etiqueta FROM diario.catalogo_estado_emocional c
            WHERE c.codigo_estado = x.categoria
            ORDER BY c.activo DESC, c.version_catalogo DESC LIMIT 1
          ) cat ON true
        ) emocion
        CROSS JOIN LATERAL (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
              'id_alerta', va.id_alerta, 'tipo_alerta', va.tipo_alerta,
              'fecha', va.fecha_alerta) ORDER BY va.fecha_alerta), '[]') AS items
          FROM seguimiento.v_alertas va
          WHERE va.id_usuario = ${idUsuario}::uuid
            AND va.id_unidad_temporal = u.id_unidad_temporal
        ) alertas
        ORDER BY cronograma_vigente,
          CASE WHEN e.id_unidad_temporal IS NULL THEN ut.fecha_inicio END,
          u.orden_unidad, inicio`;
    } catch (error: unknown) {
      throw new HistorialNoDisponibleException(error);
    }
  }
}
