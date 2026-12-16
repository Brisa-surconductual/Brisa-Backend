import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  ProcesoProgramadoRepository,
  type EstadoRecalculoUsuarios,
  type EstudianteProgramado,
  type ResumenProceso,
} from '../../application/ports/proceso-programado.repository';

@Injectable()
export class PrismaProcesoProgramadoRepository implements ProcesoProgramadoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async liberarColgadas(sinAvanceMs: number): Promise<number> {
    return this.prisma.$executeRaw`
      SELECT seguimiento.fn_finalizar_ejecucion_programada(id_ejecucion, 'FALLIDA')
      FROM seguimiento.ejecuciones_programadas
      WHERE estado = 'EN_CURSO'
        AND fecha_actualizacion <= now() - make_interval(secs => ${sinAvanceMs / 1000}::float8)`;
  }

  async iniciar(fecha: string): Promise<string | null> {
    try {
      const [fila] = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT seguimiento.fn_iniciar_ejecucion_programada(${fecha}::date)::text AS id`;
      return fila.id;
    } catch (cause) {
      if (
        cause instanceof Error &&
        cause.message.includes('EJECUCION_EN_CURSO')
      )
        return null;
      throw cause;
    }
  }

  async completadaEn(fecha: string): Promise<boolean> {
    const [fila] = await this.prisma.$queryRaw<{ existe: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM seguimiento.ejecuciones_programadas
        WHERE fecha_ejecucion = ${fecha}::date AND estado = 'COMPLETADA') AS existe`;
    return fila.existe;
  }

  async interrumpidaEn(fecha: string): Promise<boolean> {
    const [fila] = await this.prisma.$queryRaw<{ existe: boolean }[]>`
      SELECT count(*) > 0 AND bool_and(estado <> 'COMPLETADA') AS existe
      FROM seguimiento.ejecuciones_programadas WHERE fecha_ejecucion = ${fecha}::date`;
    return fila.existe === true;
  }

  async estadoRecalculo(
    idsUsuario: string[],
  ): Promise<EstadoRecalculoUsuarios> {
    const filas = await this.prisma.$queryRaw<
      { idUsuario: string; pendiente: boolean; fallido: boolean }[]
    >`
      SELECT c.id_usuario AS "idUsuario",
        bool_or(c.estado IN ('PENDIENTE', 'EN_PROCESO')) AS pendiente,
        (array_agg(c.ultimo_error IS NOT NULL ORDER BY c.fecha_creacion DESC))[1] AS fallido
      FROM seguimiento.cola_recalculo c
      WHERE c.id_usuario = ANY(${idsUsuario}::uuid[])
      GROUP BY c.id_usuario`;
    return {
      pendientes: filas.filter((f) => f.pendiente).map((f) => f.idUsuario),
      fallidos: filas.filter((f) => f.fallido).map((f) => f.idUsuario),
    };
  }

  listarEstudiantes(
    fecha: string,
    cursor: string | null,
    limite: number,
  ): Promise<EstudianteProgramado[]> {
    return this.prisma.$queryRaw<EstudianteProgramado[]>`
      SELECT u.id_usuario AS "idUsuario",
        EXISTS (SELECT 1 FROM seguimiento.ejecuciones_usuario e
          WHERE e.id_usuario = u.id_usuario AND e.fecha_ejecucion = ${fecha}::date
            AND e.resultado = 'EXITOSO') AS "yaProcesado"
      FROM usuario.usuarios u
      JOIN cronograma.cronogramas_usuario cu ON cu.id_usuario = u.id_usuario
      JOIN cronograma.cronogramas c ON c.id_cronograma = cu.id_cronograma
      WHERE u.rol = 'ESTUDIANTE' AND u.estado_cuenta = 'ACTIVA' AND c.estado = 'ACTIVO'
        AND (${cursor}::uuid IS NULL OR u.id_usuario > ${cursor}::uuid)
      ORDER BY u.id_usuario
      LIMIT ${limite}`;
  }

  async tieneCierresPendientes(idUsuario: string): Promise<boolean> {
    const [fila] = await this.prisma.$queryRaw<{ existe: boolean }[]>`
      SELECT (
        EXISTS (SELECT 1 FROM seguimiento.fn_unidades_pendientes_cierre(${idUsuario}::uuid))
        -- RF-75: un cierre registrado cuya cadena RF-69 → RF-74 quedó a medias también se reintenta.
        OR EXISTS (SELECT 1 FROM seguimiento.fn_unidades_cierre_incompleto(${idUsuario}::uuid))
      ) AS existe`;
    return fila.existe;
  }

  async encolar(idUsuario: string, conCierre: boolean): Promise<void> {
    // Sin ventana: el propio proceso calcula enseguida.
    await this.prisma.$queryRaw`
      SELECT (seguimiento.fn_encolar_recalculo(${idUsuario}::uuid, f.fuente, NULL, interval '0')).r_id_trabajo
      FROM unnest(ARRAY['RECALCULO_PROGRAMADO', 'CIERRE_UNIDAD']::seguimiento.fuente_evento_enum[])
        AS f(fuente)
      WHERE f.fuente = 'RECALCULO_PROGRAMADO' OR ${conCierre}::boolean`;
  }

  async registrarUsuario(
    idEjecucion: string,
    idUsuario: string,
    fecha: string,
    error: string | null,
  ): Promise<void> {
    const resultado = error === null ? 'EXITOSO' : 'FALLIDO';
    await this.prisma.$queryRaw`
      SELECT seguimiento.fn_registrar_usuario_procesado(${idEjecucion}::uuid, ${idUsuario}::uuid,
        ${fecha}::date, ${resultado}::seguimiento.estado_recalculo_enum, ${error}::text)`;
  }

  async contarCierres(idEjecucion: string): Promise<number> {
    const [fila] = await this.prisma.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total FROM seguimiento.cierres_unidad c
      JOIN seguimiento.ejecuciones_programadas e ON e.id_ejecucion = ${idEjecucion}::uuid
      WHERE c.fecha_cierre >= e.fecha_inicio`;
    return fila.total;
  }

  async finalizar(
    idEjecucion: string,
    estado: 'COMPLETADA' | 'FALLIDA',
    resumen: ResumenProceso,
  ): Promise<void> {
    const incidencias = [
      ...resumen.pasosFallidos,
      ...(resumen.usuariosFallidos > 0 ? ['USUARIOS_FALLIDOS'] : []),
      ...(estado === 'FALLIDA' ? ['PROCESO_INTERRUMPIDO'] : []),
    ];
    const resultado =
      estado === 'FALLIDA'
        ? 'FALLIDO'
        : incidencias.length > 0
          ? 'PARCIAL'
          : 'EXITOSO';
    const contadores = JSON.stringify({
      sesiones_abandonadas_consolidadas: resumen.sesionesAbandonadas,
      unidades_cerradas: resumen.unidadesCerradas,
    });
    await this.prisma.$transaction([
      this.prisma.$executeRaw`
        SELECT seguimiento.fn_finalizar_ejecucion_programada(${idEjecucion}::uuid,
          ${estado}::seguimiento.estado_ejecucion_enum, ${contadores}::jsonb)`,
      this.prisma.$executeRaw`
        SELECT seguimiento.fn_registrar_bitacora('PROCESO_PROGRAMADO', NULL, NULL, ${idEjecucion}::uuid,
          ${JSON.stringify([resumen])}::jsonb, ${resultado}::seguimiento.estado_recalculo_enum,
          ${resumen.duracionMs}::int, ${incidencias.join(',') || null}::text,
          ${incidencias.length > 0})`,
    ]);
  }
}
