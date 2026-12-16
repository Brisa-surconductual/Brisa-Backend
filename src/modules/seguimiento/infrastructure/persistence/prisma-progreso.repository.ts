import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import type { LogroCumplido } from '../../domain/progreso/logros.evaluador';
import {
  ProgresoRepository,
  type CierreAGuardar,
  type CierreExistente,
  type FuentesLogros,
  type FuentesPuntaje,
  type LogroCatalogo,
  type PlantillaVigente,
  type Traza,
  type UltimoCierre,
  type UnidadPorCerrar,
} from '../../application/ports/progreso.repository';
import type { TendenciaPuntaje } from '../../domain/progreso/puntaje-progreso.calculador';
import { configuracionRecalculo } from '../../application/services/configuracion-recalculo';

const json = (valor: unknown): string => JSON.stringify(valor);

@Injectable()
export class PrismaProgresoRepository implements ProgresoRepository {
  constructor(private readonly prisma: PrismaService) {}

  unidadesPorCerrar(
    idUsuario: string,
    ahora: Date,
  ): Promise<UnidadPorCerrar[]> {
    return this.prisma.$queryRaw<UnidadPorCerrar[]>`
      SELECT x.id_unidad_temporal, x.orden_unidad, x.cerrada FROM (
        SELECT r_id_unidad_temporal AS id_unidad_temporal, r_orden_unidad AS orden_unidad, false AS cerrada
        FROM seguimiento.fn_unidades_pendientes_cierre(${idUsuario}::uuid, ${ahora}::timestamptz)
        UNION ALL
        SELECT r_id_unidad_temporal, r_orden_unidad, true
        FROM seguimiento.fn_unidades_cierre_incompleto(${idUsuario}::uuid)
      ) x ORDER BY x.orden_unidad`;
  }

  async cierreExistente(
    idUsuario: string,
    idUnidad: string,
  ): Promise<CierreExistente | null> {
    const [fila] = await this.prisma.$queryRaw<CierreExistente[]>`
      SELECT c.sin_participacion, c.racha_al_cierre, n.nivel::text AS nivel,
        p.puntaje::float8 AS puntaje
      FROM seguimiento.cierres_unidad c
      LEFT JOIN seguimiento.puntajes_progreso p
        ON p.id_usuario = c.id_usuario AND p.id_unidad_temporal = c.id_unidad_temporal
      LEFT JOIN seguimiento.niveles_progreso n
        ON n.id_usuario = c.id_usuario AND n.id_unidad_temporal = c.id_unidad_temporal
      WHERE c.id_usuario = ${idUsuario}::uuid AND c.id_unidad_temporal = ${idUnidad}::uuid`;
    return fila ?? null;
  }

  async fuentesPuntaje(
    idUsuario: string,
    idUnidad: string,
  ): Promise<FuentesPuntaje> {
    const [tendencia, adherencia, distribucion, racha] = await Promise.all([
      this.prisma.$queryRaw<{ valor: TendenciaPuntaje }[]>`
        SELECT tendencia::text AS valor FROM seguimiento.tendencias_consumo
        WHERE id_usuario = ${idUsuario}::uuid AND id_unidad_temporal = ${idUnidad}::uuid
          AND tipo_valor = 'DEFINITIVO'`,
      this.prisma.$queryRaw<{ indice: number | null }[]>`
        SELECT indice::float8 AS indice FROM seguimiento.adherencia_global
        WHERE id_usuario = ${idUsuario}::uuid AND id_unidad_temporal = ${idUnidad}::uuid
          AND tipo_valor = 'DEFINITIVO'`,
      this.prisma.$queryRaw<{ distribucion: FuentesPuntaje['distribucion'] }[]>`
        SELECT distribucion FROM seguimiento.distribuciones_emocionales
        WHERE id_usuario = ${idUsuario}::uuid AND periodo_agrupacion = 'POR_UNIDAD_CRONOGRAMA'
          AND periodo_referencia = ${idUnidad}`,
      this.prisma.$queryRaw<{ racha_activa: number }[]>`
        SELECT racha_activa FROM seguimiento.rachas WHERE id_usuario = ${idUsuario}::uuid`,
    ]);
    return {
      tendencia: tendencia[0] ? { valor: tendencia[0].valor } : null,
      adherencia: adherencia[0] ? { indice: adherencia[0].indice } : null,
      distribucion: distribucion[0]?.distribucion ?? [],
      racha_activa: racha[0]?.racha_activa ?? 0,
    };
  }

  async fuentesLogros(
    idUsuario: string,
    idUnidad: string | null,
  ): Promise<FuentesLogros> {
    const [fila] = await this.prisma.$queryRaw<FuentesLogros[]>`
      SELECT
        (SELECT racha_activa FROM seguimiento.rachas WHERE id_usuario = ${idUsuario}::uuid) AS racha_activa,
        (SELECT promedio::float8 FROM seguimiento.frecuencias_unidad
          WHERE id_usuario = ${idUsuario}::uuid AND id_unidad_temporal = ${idUnidad}::uuid) AS frecuencia_unidad,
        (SELECT porcentaje::float8 FROM seguimiento.adherencia_sesiones
          WHERE id_usuario = ${idUsuario}::uuid AND id_unidad_temporal = ${idUnidad}::uuid) AS adherencia_sesiones,
        (SELECT frecuencia_uso FROM seguimiento.uso_diario
          WHERE id_usuario = ${idUsuario}::uuid AND id_unidad_temporal = ${idUnidad}::uuid) AS dias_con_entrada,
        CASE WHEN ${idUnidad}::uuid IS NULL THEN NULL ELSE
          (SELECT count(*)::int FROM seguimiento.episodios_craving
            WHERE id_usuario = ${idUsuario}::uuid AND id_unidad_temporal = ${idUnidad}::uuid) END AS episodios_unidad,
        (SELECT CASE WHEN anterior.id_unidad_temporal IS NULL THEN NULL ELSE
            (SELECT count(*)::int FROM seguimiento.episodios_craving e
              WHERE e.id_usuario = ${idUsuario}::uuid AND e.id_unidad_temporal = anterior.id_unidad_temporal) END
          FROM cronograma.unidades_temporales actual
          LEFT JOIN cronograma.unidades_temporales anterior
            ON anterior.id_cronograma = actual.id_cronograma AND anterior.orden_unidad = actual.orden_unidad - 1
          WHERE actual.id_unidad_temporal = ${idUnidad}::uuid) AS episodios_anterior`;
    return fila;
  }

  registrarCierre(datos: CierreAGuardar): Promise<boolean> {
    const { puntaje: p, nivel: n } = datos;
    return this.prisma.$transaction(
      async (tx) => {
        const [{ nuevo }] = await tx.$queryRaw<{ nuevo: boolean }[]>`
          SELECT seguimiento.fn_registrar_cierre_unidad(
            ${datos.idUsuario}::uuid, ${datos.idUnidad}::uuid, ${datos.racha}::int,
            NULL::uuid, ${datos.ahora}::timestamptz, ${datos.sinParticipacion}::boolean) AS nuevo`;
        await tx.$executeRaw`
          INSERT INTO seguimiento.puntajes_progreso (
            id_usuario, id_unidad_temporal, puntaje, causa, valor_consumo, valor_adherencia, valor_emocional,
            pesos_utilizados, tabla_puntaje_utilizada, indicadores_incluidos, version_regla,
            parametros_usados, referencia_datos_fuente, timestamp_calculo, observacion_calculo)
          VALUES (${datos.idUsuario}::uuid, ${datos.idUnidad}::uuid, ${p.puntaje}::numeric,
            ${p.causa}::seguimiento.causa_no_calculada_enum, ${p.valor_consumo}::numeric,
            ${p.valor_adherencia}::numeric, ${p.valor_emocional}::numeric,
            ${json(p.pesos_utilizados)}::jsonb, ${json(p.tabla_puntaje_utilizada)}::jsonb,
            ${p.indicadores_incluidos}::text[], ${p.version_regla},
            ${json(p.parametros_usados)}::jsonb, ${json(p.referencia_datos_fuente)}::jsonb,
            ${datos.ahora}::timestamptz, ${p.observacion_calculo})
          ON CONFLICT DO NOTHING`;
        await tx.$executeRaw`
          INSERT INTO seguimiento.niveles_progreso (
            id_usuario, id_unidad_temporal, nivel, causa, puntaje, rangos_aplicados, version_regla,
            parametros_usados, referencia_datos_fuente, timestamp_calculo)
          VALUES (${datos.idUsuario}::uuid, ${datos.idUnidad}::uuid,
            ${n.nivel}::seguimiento.nivel_progreso_enum, ${n.causa}::seguimiento.causa_no_calculada_enum,
            ${n.puntaje}::numeric, ${json(n.rangos_aplicados)}::jsonb, ${n.version_regla},
            ${json(n.parametros_usados)}::jsonb, ${json(n.referencia_datos_fuente)}::jsonb,
            ${datos.ahora}::timestamptz)
          ON CONFLICT DO NOTHING`;
        return nuevo;
      },
      { timeout: configuracionRecalculo().timeoutMs },
    );
  }

  async registrarLogros(
    idUsuario: string,
    idUnidad: string | null,
    logros: LogroCumplido[],
    traza: Traza,
    ahora: Date,
  ): Promise<string[]> {
    const nuevos = await this.prisma.$queryRaw<{ codigo_logro: string }[]>`
      INSERT INTO seguimiento.hitos_logro (
        id_usuario, codigo_logro, fecha_cumplimiento, condicion_snapshot, indicador_base, valor_alcanzado,
        id_unidad_temporal, version_regla, parametros_usados, referencia_datos_fuente, timestamp_calculo)
      SELECT ${idUsuario}::uuid, c.codigo_logro, ${ahora}::timestamptz, c.condicion,
        x.indicador_base::seguimiento.indicador_enum, x.valor_alcanzado, ${idUnidad}::uuid,
        ${traza.version_regla}, ${json(traza.parametros_usados)}::jsonb,
        ${json(traza.referencia_datos_fuente)}::jsonb, ${ahora}::timestamptz
      FROM jsonb_to_recordset(${json(logros)}::jsonb)
        AS x(codigo_logro text, indicador_base text, valor_alcanzado numeric)
      JOIN seguimiento.catalogo_logros c ON c.codigo_logro = x.codigo_logro AND c.activo
      ON CONFLICT (id_usuario, codigo_logro) DO NOTHING
      RETURNING codigo_logro`;
    return nuevos.map(({ codigo_logro }) => codigo_logro);
  }

  async plantillaVigente(nivel: string): Promise<PlantillaVigente | null> {
    const [fila] = await this.prisma.$queryRaw<PlantillaVigente[]>`
      SELECT version, texto, provisional FROM seguimiento.plantillas_retroalimentacion
      WHERE nivel = ${nivel}::seguimiento.nivel_progreso_enum AND vigente`;
    return fila ?? null;
  }

  async registrarRetroalimentacion(
    idUsuario: string,
    idUnidad: string,
    nivel: string,
    plantilla: PlantillaVigente,
    traza: Traza,
    ahora: Date,
  ): Promise<boolean> {
    const insertadas = await this.prisma.$executeRaw`
      INSERT INTO seguimiento.retroalimentaciones (
        id_usuario, id_unidad_temporal, nivel, version_plantilla, mensaje, version_regla,
        parametros_usados, referencia_datos_fuente, timestamp_calculo)
      VALUES (${idUsuario}::uuid, ${idUnidad}::uuid, ${nivel}::seguimiento.nivel_progreso_enum,
        ${plantilla.version}::int, ${plantilla.texto}, ${traza.version_regla},
        ${json(traza.parametros_usados)}::jsonb, ${json(traza.referencia_datos_fuente)}::jsonb,
        ${ahora}::timestamptz)
      ON CONFLICT DO NOTHING`;
    return insertadas > 0;
  }

  catalogoLogros(idUsuario: string): Promise<LogroCatalogo[]> {
    return this.prisma.$queryRaw<LogroCatalogo[]>`
      SELECT c.codigo_logro AS codigo, c.nombre, c.descripcion, (h.id_hito IS NOT NULL) AS alcanzado,
        to_char(seguimiento.fn_dia_local(h.fecha_cumplimiento), 'YYYY-MM-DD') AS fecha_cumplimiento,
        h.condicion_snapshot AS condicion
      FROM seguimiento.catalogo_logros c
      LEFT JOIN seguimiento.hitos_logro h
        ON h.codigo_logro = c.codigo_logro AND h.id_usuario = ${idUsuario}::uuid
      WHERE c.activo ORDER BY c.codigo_logro`;
  }

  async ultimoCierre(idUsuario: string): Promise<UltimoCierre | null> {
    const [fila] = await this.prisma.$queryRaw<UltimoCierre[]>`
      SELECT c.id_unidad_temporal, ut.nombre_unidad, c.orden_unidad,
        to_char(c.fecha_cierre AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS fecha_cierre,
        p.puntaje::float8 AS puntaje, COALESCE(n.causa, p.causa)::text AS causa, n.nivel::text AS nivel,
        c.sin_participacion,
        CASE WHEN r.id_retroalimentacion IS NULL THEN NULL ELSE jsonb_build_object(
          'mensaje', r.mensaje, 'version_plantilla', r.version_plantilla,
          'provisional', COALESCE(pl.provisional, false)) END AS retroalimentacion,
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object('codigo', cl.codigo_logro, 'nombre', cl.nombre,
            'descripcion', cl.descripcion) ORDER BY cl.codigo_logro)
          FROM seguimiento.hitos_logro h
          JOIN seguimiento.catalogo_logros cl ON cl.codigo_logro = h.codigo_logro
          WHERE h.id_usuario = c.id_usuario AND h.id_unidad_temporal = c.id_unidad_temporal
        ), '[]'::jsonb) AS logros
      FROM seguimiento.cierres_unidad c
      JOIN cronograma.unidades_temporales ut ON ut.id_unidad_temporal = c.id_unidad_temporal
      LEFT JOIN seguimiento.puntajes_progreso p
        ON p.id_usuario = c.id_usuario AND p.id_unidad_temporal = c.id_unidad_temporal
      LEFT JOIN seguimiento.niveles_progreso n
        ON n.id_usuario = c.id_usuario AND n.id_unidad_temporal = c.id_unidad_temporal
      LEFT JOIN seguimiento.retroalimentaciones r
        ON r.id_usuario = c.id_usuario AND r.id_unidad_temporal = c.id_unidad_temporal
      LEFT JOIN seguimiento.plantillas_retroalimentacion pl
        ON pl.nivel = r.nivel AND pl.version = r.version_plantilla
      WHERE c.id_usuario = ${idUsuario}::uuid
      ORDER BY c.orden_unidad DESC, c.fecha_cierre DESC LIMIT 1`;
    return fila ?? null;
  }
}
