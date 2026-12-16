import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  InactividadRepository,
  type MotivoFalloInactividad,
} from '../../application/ports/inactividad.repository';

type FuenteActividad =
  | 'NUEVA_SESION_CHAT'
  | 'ENTRADA_CHAT'
  | 'SOS_ACTIVADO'
  | 'NUEVA_ENTRADA_DIARIO';

interface Actividad {
  fecha: Date;
  fuente: FuenteActividad;
}

@Injectable()
export class PrismaInactividadRepository implements InactividadRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listarUsuarios(
    hasta: Date,
    cursor: string | null,
    limite: number,
  ): Promise<string[]> {
    const filas = await this.prisma.$queryRaw<{ id_usuario: string }[]>`
      SELECT c.id_usuario
      FROM cronograma.cronogramas_usuario c JOIN usuario.usuarios u USING (id_usuario)
      WHERE u.rol = 'ESTUDIANTE' AND u.estado_cuenta = 'ACTIVA'
        AND COALESCE(c.fecha_inicio_programa, c.fecha_inicio_usuario) <= ${hasta}
        AND (${cursor}::uuid IS NULL OR c.id_usuario > ${cursor}::uuid)
      ORDER BY c.id_usuario LIMIT ${limite}`;
    return filas.map(({ id_usuario }) => id_usuario);
  }

  async evaluar(
    id: string,
    hasta: Date,
    consultarChat: () => Promise<Date | null>,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await bloquear(tx, id);
      const [programa] = await tx.$queryRaw<{ inicio: Date }[]>`
        SELECT COALESCE(c.fecha_inicio_programa, c.fecha_inicio_usuario) AS inicio
        FROM cronograma.cronogramas_usuario c JOIN usuario.usuarios u USING (id_usuario)
        WHERE c.id_usuario = ${id}::uuid AND u.rol = 'ESTUDIANTE' AND u.estado_cuenta = 'ACTIVA'`;
      if (!programa || programa.inicio > hasta) return;

      const consolidada = await ultimaActividad(tx, id, hasta);
      const chat = await consultarChat();
      const actividad =
        chat && (!consolidada || chat > consolidada.fecha)
          ? { fecha: chat, fuente: 'NUEVA_SESION_CHAT' as const }
          : consolidada;
      if (actividad) await resolverPorActividad(tx, id, actividad);
      const base =
        actividad && actividad.fecha > programa.inicio
          ? actividad.fecha
          : programa.inicio;
      await tx.$queryRaw`
        WITH rango AS (
          SELECT seguimiento.fn_dia_local(${base}::timestamptz) AS desde,
                 seguimiento.fn_dia_local(${hasta}::timestamptz) AS hasta
        ), pausas AS MATERIALIZED (
          SELECT inicio, fin FROM cronograma.fn_pausas_efectivas_usuario(${id}::uuid)
          WHERE inicio <= ${hasta} AND fin > ${base}
        )
        SELECT a.r_accion, a.r_id_alerta
        FROM rango
        CROSS JOIN LATERAL seguimiento.fn_evaluar_inactividad(
          ${id}::uuid, rango.hasta, rango.desde,
          (SELECT count(*)::int
           FROM generate_series((rango.desde + 1)::timestamp, rango.hasta::timestamp, interval '1 day') d(dia)
           WHERE EXISTS (SELECT 1 FROM pausas p
             WHERE p.inicio < ((d.dia + interval '1 day') AT TIME ZONE 'America/Bogota')
               AND p.fin > (d.dia AT TIME ZONE 'America/Bogota')))
        ) a`;
    });
  }

  resolver(id: string, hasta: Date): Promise<string | null> {
    return this.prisma.$transaction(async (tx) => {
      await bloquear(tx, id);
      const actividad = await ultimaActividad(tx, id, hasta);
      return actividad ? resolverPorActividad(tx, id, actividad) : null;
    });
  }

  async registrarFalloProgramado(
    id: string,
    motivo: MotivoFalloInactividad,
  ): Promise<void> {
    await this.prisma.$queryRaw`
      SELECT seguimiento.fn_registrar_bitacora(
        'PROCESO_PROGRAMADO', ${id}::uuid, 'RECALCULO_PROGRAMADO', NULL,
        jsonb_build_array(jsonb_build_object('indicador', 'INACTIVIDAD',
          'accion', 'EVALUACION_DIARIA', 'motivo', ${motivo}::text)),
        'FALLIDO', 0, 'No se pudo completar la evaluación diaria de inactividad.', true
      )`;
  }
}

async function bloquear(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 68))`;
}

async function ultimaActividad(
  tx: Prisma.TransactionClient,
  id: string,
  hasta: Date,
): Promise<Actividad | null> {
  const [fila] = await tx.$queryRaw<Actividad[]>`
    SELECT fecha, fuente FROM (
      SELECT fecha_hora_registro AS fecha, 'NUEVA_ENTRADA_DIARIO' AS fuente
      FROM seguimiento.entradas_diario WHERE id_usuario = ${id}::uuid AND fecha_hora_registro <= ${hasta}
      UNION ALL
      SELECT fecha_ultima_entrada, 'ENTRADA_CHAT'
      FROM seguimiento.actividad_entrada_chat WHERE id_usuario = ${id}::uuid AND fecha_ultima_entrada <= ${hasta}
      UNION ALL
      SELECT CASE WHEN fecha_fin <= ${hasta} THEN GREATEST(fecha_inicio, fecha_fin) ELSE fecha_inicio END,
        CASE WHEN tipo_sesion = 'SOS' THEN 'SOS_ACTIVADO' ELSE 'NUEVA_SESION_CHAT' END
      FROM seguimiento.sesiones_chat WHERE id_usuario = ${id}::uuid AND fecha_inicio <= ${hasta}
    ) actividad ORDER BY fecha DESC, fuente LIMIT 1`;
  return fila ?? null;
}

async function resolverPorActividad(
  tx: Prisma.TransactionClient,
  id: string,
  actividad: Actividad,
): Promise<string | null> {
  const [resuelta] = await tx.$queryRaw<{ r_id_alerta: string }[]>`
    SELECT r_id_alerta FROM seguimiento.fn_resolver_inactividad(
      ${id}::uuid, ${actividad.fecha}::timestamptz, ${actividad.fuente}::seguimiento.fuente_evento_enum
    )`;
  return resuelta?.r_id_alerta ?? null;
}
