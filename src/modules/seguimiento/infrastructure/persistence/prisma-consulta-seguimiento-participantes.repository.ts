import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  ConsultaSeguimientoParticipantesPort,
  type AlertaSeguimiento,
  type AlertasParticipanteSeguimiento,
  type ResumenParticipanteSeguimiento,
  type UnidadParticipanteSeguimiento,
} from '../../application/ports/consulta-seguimiento-participantes.port';

const ALERTA_JSON = Prisma.sql`jsonb_build_object(
  'id_alerta', a.id_alerta, 'tipo_alerta', a.tipo_alerta, 'fuente_rf', a.fuente_rf,
  'fecha_alerta', a.fecha_alerta, 'estado_senal', a.estado_senal)`;
const ES_ALERTA_ABIERTA = Prisma.sql`NOT a.atendida AND a.estado_senal IS DISTINCT FROM 'RESUELTA'`;
const ES_ALERTA_CERRADA = Prisma.sql`NOT (${ES_ALERTA_ABIERTA})`;
const alertasJson = (filtro = Prisma.sql`true`) =>
  Prisma.sql`COALESCE(jsonb_agg(${ALERTA_JSON} ORDER BY a.fecha_alerta DESC, a.id_alerta)
    FILTER (WHERE ${filtro}), '[]')`;
type AlertaIdentificada = AlertaSeguimiento & { codigo_participante: string };

@Injectable()
export class PrismaConsultaSeguimientoParticipantesRepository implements ConsultaSeguimientoParticipantesPort {
  constructor(private readonly prisma: PrismaService) {}

  async resumen(
    codigo: string,
  ): Promise<ResumenParticipanteSeguimiento | null> {
    const [resultado] = await this.indicadoresLote([codigo]);
    return resultado ?? null;
  }

  async alertas(
    codigo: string,
    offset: number,
    limite: number,
  ): Promise<AlertasParticipanteSeguimiento | null> {
    const [resultado] = await this.prisma.$queryRaw<
      AlertasParticipanteSeguimiento[]
    >`
      WITH alertas AS MATERIALIZED (
        SELECT a.* FROM administrativo.fn_participantes_seguimiento(ARRAY[${codigo}]::text[]) p
        JOIN seguimiento.v_alertas a USING (id_usuario)
      )
      SELECT (SELECT count(*)::int FROM alertas) AS total, ${alertasJson()} AS alertas
      FROM (SELECT * FROM alertas ORDER BY fecha_alerta DESC, id_alerta OFFSET ${offset} LIMIT ${limite}) a`;
    return resultado.total > 0 ? resultado : null;
  }

  async alerta(id: string): Promise<AlertaIdentificada | null> {
    const [resultado] = await this.prisma.$queryRaw<AlertaIdentificada[]>`
      SELECT p.codigo_participante, a.id_alerta, a.tipo_alerta::text, a.fuente_rf,
             a.fecha_alerta::text, a.estado_senal::text
      FROM seguimiento.v_alertas a
      CROSS JOIN LATERAL administrativo.fn_participantes_seguimiento(NULL, a.id_usuario) p
      WHERE a.id_alerta = ${id}::uuid`;
    return resultado ?? null;
  }

  alertasActivasLote(codigos: string[]): Promise<AlertaIdentificada[]> {
    if (codigos.length === 0) return Promise.resolve([]);
    return this.prisma.$queryRaw<AlertaIdentificada[]>`
      SELECT p.codigo_participante, a.id_alerta, a.tipo_alerta::text, a.fuente_rf,
             a.fecha_alerta::text, a.estado_senal::text
      FROM administrativo.fn_participantes_seguimiento(${codigos}::text[]) p
      JOIN seguimiento.v_alertas a USING (id_usuario)
      WHERE ${ES_ALERTA_ABIERTA} ORDER BY p.codigo_participante, a.fecha_alerta DESC, a.id_alerta`;
  }

  historial(codigo: string): Promise<UnidadParticipanteSeguimiento[]> {
    return this.prisma.$queryRaw<UnidadParticipanteSeguimiento[]>`
      SELECT h.orden_unidad, h.nombre_unidad,
        COALESCE(e.fecha_inicio_efectiva, u.fecha_inicio)::text AS inicio,
        COALESCE(e.fecha_fin_efectiva, u.fecha_fin)::text AS fin,
        CASE WHEN h.sin_participacion THEN NULL ELSE NULLIF(h.nivel, 'NO_CLASIFICABLE')::text END AS nivel,
        h.sin_participacion, h.adherencia_global::float8 AS adherencia,
        h.craving_promedio::float8 AS craving, alertas.items AS alertas
      FROM administrativo.fn_participantes_seguimiento(ARRAY[${codigo}]::text[]) p
      JOIN seguimiento.v_historial_progreso h USING (id_usuario)
      JOIN cronograma.unidades_temporales u ON u.id_unidad_temporal = h.id_unidad_temporal
      LEFT JOIN LATERAL cronograma.fn_unidades_efectivas_usuario(p.id_usuario) e
        ON e.id_unidad_temporal = h.id_unidad_temporal
      CROSS JOIN LATERAL (
        SELECT ${alertasJson()} AS items FROM seguimiento.v_alertas a
        WHERE a.id_usuario = p.id_usuario AND a.id_unidad_temporal = h.id_unidad_temporal
      ) alertas
      ORDER BY h.orden_unidad, h.fecha_cierre, h.id_unidad_temporal`;
  }

  indicadoresLote(
    codigos: string[],
  ): Promise<ResumenParticipanteSeguimiento[]> {
    if (codigos.length === 0) return Promise.resolve([]);
    return this.prisma.$queryRaw<ResumenParticipanteSeguimiento[]>`
      SELECT p.codigo_participante, a.indice::float8 AS adherencia,
        CASE WHEN n.sin_participacion THEN NULL ELSE NULLIF(n.nivel, 'NO_CLASIFICABLE')::text END AS nivel,
        COALESCE(n.sin_participacion, false) AS sin_participacion, t.tendencia::text,
        d.dias, c.total AS unidades_cerradas, alertas.items AS alertas,
        alertas.cerradas AS alertas_cerradas, estados.items AS estados,
        -- Un intento fallido no rejuvenece los valores: solo cuenta si no hay ninguno.
        COALESCE(greatest(a.timestamp_calculo, n.timestamp_calculo, t.timestamp_calculo, d.fecha, c.fecha, alertas.fecha),
          estados.fecha, alertas.fecha_cerradas) AS fecha
      FROM administrativo.fn_participantes_seguimiento(${codigos}::text[]) p
      LEFT JOIN LATERAL (
        SELECT indice, timestamp_calculo FROM seguimiento.adherencia_global
        WHERE id_usuario = p.id_usuario ORDER BY timestamp_calculo DESC, id_unidad_temporal DESC LIMIT 1
      ) a ON true
      LEFT JOIN LATERAL (
        SELECT np.nivel, np.timestamp_calculo, COALESCE(cu.sin_participacion, false) AS sin_participacion
        FROM seguimiento.niveles_progreso np
        LEFT JOIN seguimiento.cierres_unidad cu
          ON cu.id_usuario = np.id_usuario AND cu.id_unidad_temporal = np.id_unidad_temporal
        WHERE np.id_usuario = p.id_usuario
        ORDER BY np.timestamp_calculo DESC, np.id_unidad_temporal DESC LIMIT 1
      ) n ON true
      LEFT JOIN LATERAL (
        SELECT tendencia, timestamp_calculo FROM seguimiento.tendencias_consumo
        WHERE id_usuario = p.id_usuario ORDER BY timestamp_calculo DESC, id_unidad_temporal DESC LIMIT 1
      ) t ON true
      CROSS JOIN LATERAL (
        SELECT sum(frecuencia_uso)::int AS dias, max(timestamp_calculo) AS fecha
        FROM seguimiento.uso_diario WHERE id_usuario = p.id_usuario
      ) d
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS total, max(fecha_cierre) AS fecha
        FROM seguimiento.cierres_unidad WHERE id_usuario = p.id_usuario
      ) c
      CROSS JOIN LATERAL (
        SELECT ${alertasJson(ES_ALERTA_ABIERTA)} AS items,
          ${alertasJson(ES_ALERTA_CERRADA)} AS cerradas,
          max(a.fecha_alerta) FILTER (WHERE ${ES_ALERTA_ABIERTA}) AS fecha,
          max(a.fecha_alerta) FILTER (WHERE ${ES_ALERTA_CERRADA}) AS fecha_cerradas
        FROM seguimiento.v_alertas a WHERE a.id_usuario = p.id_usuario
      ) alertas
      CROSS JOIN LATERAL (
        SELECT COALESCE(jsonb_object_agg(e.indicador, jsonb_build_object(
            'estado', e.estado, 'fecha_ultimo_calculo',
            to_char(e.fecha_ultimo_calculo_exitoso AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))), '{}') AS items,
          max(e.fecha_ultimo_intento) AS fecha
        FROM seguimiento.estado_indicadores e
        WHERE e.id_usuario = p.id_usuario
          AND e.indicador IN ('ADHERENCIA_GLOBAL', 'USO_DIARIO', 'TENDENCIA_CONSUMO', 'NIVEL_PROGRESO')
      ) estados
      WHERE greatest(a.timestamp_calculo, n.timestamp_calculo, t.timestamp_calculo, d.fecha, c.fecha, alertas.fecha,
        estados.fecha, alertas.fecha_cerradas) IS NOT NULL
      ORDER BY p.codigo_participante`;
  }
}
