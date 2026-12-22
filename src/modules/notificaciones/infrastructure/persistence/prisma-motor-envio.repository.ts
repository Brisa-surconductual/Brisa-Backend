import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../../prisma/prisma.service';
import {
  CAUSA_GRADUACION_SIMBOLICA,
  CAUSA_SOS_ACTIVO,
} from '../../domain/enums/causa-notificacion.enum';
import type { NuevaNotificacionHistorial } from '../../domain/entities/notificacion-historial.entity';
import type { TipoMensaje } from '../../domain/mensajes.types';
import type {
  EstadoDestinatarioMotor,
  EnvioMotor,
  ResumenCupoMotor,
  SolicitudMotorPersistida,
} from '../../domain/motor-envio.types';
import { MotorEnvioRepository } from '../../domain/repositories/motor-envio.repository';
import {
  aNotificacionHistorial,
  COLUMNAS_HISTORIAL,
  type FilaHistorial,
} from '../mappers/historial-notificacion.mapper';
import {
  aEnvio,
  COLUMNAS_ENVIO,
  type FilaEnvio,
} from '../prisma-envios-push.repository';

type FilaMotor = FilaHistorial & {
  ocurrido_en: Date;
  expira_en: Date;
  generado_en: Date;
  reservado_en: Date | null;
};
type FilaEnvioMotor = FilaEnvio & { proximo_intento_en: Date };
function aEnvioMotor(fila: FilaEnvioMotor): EnvioMotor {
  return { ...aEnvio(fila), proximoIntentoEn: fila.proximo_intento_en };
}

@Injectable()
export class PrismaMotorEnvioRepository implements MotorEnvioRepository {
  constructor(private readonly prisma: PrismaService) {}

  async estadoDestinatario(
    idUsuario: string,
  ): Promise<EstadoDestinatarioMotor | null> {
    const [estado] = await this.prisma.$queryRaw<EstadoDestinatarioMotor[]>`
      SELECT activo, es_estudiante AS "esEstudiante", graduado
      FROM notificaciones.fn_estado_usuario_motor(${idUsuario}::uuid)`;
    return estado ?? null;
  }

  async vigenciaHoras(tipo: TipoMensaje): Promise<number | null> {
    const [fila] = await this.prisma.$queryRaw<{ horas: number }[]>`
      SELECT horas FROM notificaciones.vigencias_mensaje WHERE tipo=${tipo}::notificaciones.tipo_mensaje_enum`;
    return fila?.horas ?? null;
  }

  async registrar(
    n: NuevaNotificacionHistorial,
    ocurrido: Date,
    expira: Date,
    prioridad: number,
    programado = false,
  ): Promise<string | null> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT notificaciones.fn_bloquear_silencio(${n.idUsuario}::uuid)`;
        const [silencio] = await tx.$queryRaw<{ silenciado: boolean }[]>`
        SELECT notificaciones.fn_usuario_silenciado(${n.idUsuario}::uuid) AS silenciado`;
        if (silencio.silenciado && programado) return null;
        const estado = silencio.silenciado ? 'NO_ENVIADA' : n.estadoEntrega;
        const causa = silencio.silenciado
          ? CAUSA_GRADUACION_SIMBOLICA
          : n.causa;
        const [nueva] = await tx.$queryRaw<{ id_notificacion: string }[]>`
        INSERT INTO notificaciones.historial(id_notificacion,id_usuario,rol_destinatario,tipo_mensaje,id_mensaje,texto,evento,id_evento,destino,estado_entrega,causa)
        VALUES(${n.idNotificacion}::uuid,${n.idUsuario}::uuid,${n.rolDestinatario}::usuario.rol_enum,
          ${n.tipoMensaje}::notificaciones.tipo_notificacion_enum,${n.idMensaje}::uuid,${n.texto},${n.evento},${n.idEvento},${n.destino},
          ${estado}::notificaciones.estado_entrega_enum,${causa})
        ON CONFLICT (id_usuario,evento,id_evento) DO NOTHING RETURNING id_notificacion`;
        if (!nueva) {
          const [existente] = await tx.$queryRaw<{ id_notificacion: string }[]>`
          SELECT id_notificacion FROM notificaciones.historial WHERE id_usuario=${n.idUsuario}::uuid AND evento=${n.evento} AND id_evento=${n.idEvento}`;
          return existente.id_notificacion;
        }
        await tx.$executeRaw`
        INSERT INTO notificaciones.motor_envios(id_notificacion,id_usuario,ocurrido_en,expira_en,prioridad)
        VALUES(${n.idNotificacion}::uuid,${n.idUsuario}::uuid,${ocurrido}::timestamptz,${expira}::timestamptz,${prioridad}::smallint)`;
        return n.idNotificacion;
      },
      { timeout: 30_000, maxWait: 15_000 },
    );
  }

  async usuariosListos(limite: number): Promise<string[]> {
    const filas = await this.prisma.$queryRaw<{ id_usuario: string }[]>`
      SELECT m.id_usuario FROM notificaciones.motor_envios m JOIN notificaciones.historial h USING(id_notificacion)
      WHERE h.estado_entrega='PENDIENTE' AND (m.proximo_intento_en<=now() OR m.expira_en<=now()
        OR EXISTS (SELECT 1 FROM notificaciones.fn_estado_usuario_motor(m.id_usuario) WHERE graduado))
      GROUP BY m.id_usuario ORDER BY MIN(m.prioridad), MIN(m.creado_en) LIMIT ${limite}::int`;
    return filas.map((f) => f.id_usuario);
  }

  async reclamarUsuario(idUsuario: string, token: string): Promise<boolean> {
    const filas = await this.prisma.$queryRaw<{ token: string }[]>`
      INSERT INTO notificaciones.motor_reclamos(id_usuario,token,hasta)
      VALUES(${idUsuario}::uuid,${token}::uuid,clock_timestamp()+interval '5 minutes')
      ON CONFLICT(id_usuario) DO UPDATE SET token=EXCLUDED.token,hasta=EXCLUDED.hasta
      WHERE motor_reclamos.hasta<=clock_timestamp() RETURNING token`;
    return filas.length > 0;
  }

  async liberarUsuario(idUsuario: string, token: string): Promise<void> {
    await this.prisma
      .$executeRaw`DELETE FROM notificaciones.motor_reclamos WHERE id_usuario=${idUsuario}::uuid AND token=${token}::uuid`;
  }

  async vigenteReclamo(idUsuario: string, token: string): Promise<boolean> {
    const [fila] = await this.prisma.$queryRaw<{ vigente: boolean }[]>`
      SELECT EXISTS(SELECT 1 FROM notificaciones.motor_reclamos WHERE id_usuario=${idUsuario}::uuid AND token=${token}::uuid AND hasta>clock_timestamp()) AS vigente`;
    return fila.vigente;
  }

  async cancelarPorGraduacion(idUsuario: string): Promise<void> {
    await this.prisma
      .$queryRaw`SELECT notificaciones.fn_cancelar_notificaciones_graduacion(${idUsuario}::uuid)`;
  }

  async siguiente(idUsuario: string): Promise<SolicitudMotorPersistida | null> {
    const [f] = await this.prisma.$queryRawUnsafe<FilaMotor[]>(
      `
      SELECT h.*,m.ocurrido_en,m.expira_en,m.creado_en AS generado_en,m.reservado_en
      FROM notificaciones.motor_envios m JOIN LATERAL (
        SELECT ${COLUMNAS_HISTORIAL} FROM notificaciones.historial WHERE id_notificacion=m.id_notificacion AND estado_entrega='PENDIENTE'
      ) h ON true
      WHERE m.id_usuario=$1::uuid AND (m.proximo_intento_en<=now() OR m.expira_en<=now()
        OR EXISTS(SELECT 1 FROM notificaciones.fn_estado_usuario_motor(m.id_usuario) WHERE graduado))
      ORDER BY (m.expira_en<=now()) DESC,m.prioridad,m.creado_en,m.id_notificacion LIMIT 1`,
      idUsuario,
    );
    return f
      ? {
          historial: aNotificacionHistorial(f),
          ocurridoEn: f.ocurrido_en,
          expiraEn: f.expira_en,
          creadoEn: f.generado_en,
          reservadoEn: f.reservado_en,
        }
      : null;
  }

  async resumenCupo(
    idUsuario: string,
    desde: Date,
    hasta: Date,
    excluir: string,
  ): Promise<ResumenCupoMotor> {
    const [f] = await this.prisma.$queryRaw<
      { cantidad: number; ultima: Date | null }[]
    >`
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

  async seleccionar(
    id: string,
    idMensaje: string,
    texto: string,
  ): Promise<boolean> {
    const n = await this.prisma.$executeRaw`
      UPDATE notificaciones.historial SET id_mensaje=${idMensaje}::uuid,texto=${texto}
      WHERE id_notificacion=${id}::uuid AND estado_entrega='PENDIENTE' AND id_mensaje IS NULL AND texto=''`;
    return n > 0;
  }

  async reservar(
    id: string,
    idUsuario: string,
    token: string,
  ): Promise<boolean> {
    const n = await this.prisma.$executeRaw`
      UPDATE notificaciones.motor_envios m SET reservado_en=clock_timestamp()
      WHERE m.id_notificacion=${id}::uuid AND m.id_usuario=${idUsuario}::uuid
        AND EXISTS(SELECT 1 FROM notificaciones.motor_reclamos r WHERE r.id_usuario=m.id_usuario AND r.token=${token}::uuid AND r.hasta>clock_timestamp())
        AND EXISTS(SELECT 1 FROM notificaciones.historial WHERE id_notificacion=m.id_notificacion AND estado_entrega='PENDIENTE')`;
    return n > 0;
  }

  async aplazar(id: string, hasta: Date, causa: string | null): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE notificaciones.motor_envios SET proximo_intento_en=${hasta}::timestamptz,
        reservado_en=CASE WHEN ${causa}::text=${CAUSA_SOS_ACTIVO} AND NOT EXISTS(
          SELECT 1 FROM notificaciones.envios_push WHERE id_notificacion=${id}::uuid AND intentos>0
        ) THEN NULL ELSE reservado_en END WHERE id_notificacion=${id}::uuid`;
      await tx.$executeRaw`UPDATE notificaciones.historial SET causa=${causa} WHERE id_notificacion=${id}::uuid AND estado_entrega='PENDIENTE'`;
    });
  }

  async envio(id: string): Promise<EnvioMotor | null> {
    const [fila] = await this.prisma.$queryRawUnsafe<FilaEnvioMotor[]>(
      `SELECT ${COLUMNAS_ENVIO},proximo_intento_en FROM notificaciones.envios_push WHERE id_notificacion=$1::uuid`,
      id,
    );
    return fila ? aEnvioMotor(fila) : null;
  }

  async reclamarEnvio(id: string): Promise<EnvioMotor | null> {
    const [fila] = await this.prisma.$queryRawUnsafe<FilaEnvioMotor[]>(
      `UPDATE notificaciones.envios_push SET estado='EN_PROCESO',proximo_intento_en=now()
      WHERE id_notificacion=$1::uuid AND ((estado='PENDIENTE' AND proximo_intento_en<=now()) OR
        (estado='EN_PROCESO' AND proximo_intento_en<=now()-interval '5 minutes')) RETURNING ${COLUMNAS_ENVIO},proximo_intento_en`,
      id,
    );
    return fila ? aEnvioMotor(fila) : null;
  }

  async terminarEnvio(
    id: string,
    estado: 'CANCELADA' | 'EXPIRADA',
    causa: string,
  ): Promise<void> {
    await this.prisma
      .$executeRaw`UPDATE notificaciones.envios_push SET estado=${estado}::notificaciones.estado_envio_push_enum,causa=${causa}
      WHERE id_notificacion=${id}::uuid AND estado IN ('PENDIENTE','EN_PROCESO')`;
  }
}
