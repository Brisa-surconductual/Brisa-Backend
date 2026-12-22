import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { CAUSA_GRADUACION_SIMBOLICA } from '../domain/enums/causa-notificacion.enum';
import { consultarEstadoSos } from '../../chat/infrastructure/persistence/prisma-estado-sos.adapter';
import { bloqueadoPorSos } from '../domain/policies/bloqueo-sos.policy';
import { leerMaximoBloqueoSos } from './prisma-parametros-notificacion.repository';
import type {
  CausaEnvioPush,
  EnvioPush,
  EstadoEnvioPush,
  PayloadPush,
  ResultadoIntentoEnvio,
  UrgenciaPush,
} from '../domain/push.types';
import {
  EnviosPushRepository,
  type NuevoEnvioPush,
} from '../domain/repositories/envios-push.repository';

export interface FilaEnvio {
  id_envio: string;
  id_notificacion: string;
  id_usuario: string;
  payload: PayloadPush;
  urgencia: UrgenciaPush;
  topic: string | null;
  expira_en: Date;
  estado: EstadoEnvioPush;
  intentos: number;
  causa: CausaEnvioPush | null;
  entregado_en: Date | null;
}

export const COLUMNAS_ENVIO = `id_envio, id_notificacion, id_usuario, payload, urgencia, topic,
  expira_en, estado::text AS estado, intentos, causa, entregado_en`;

/** Minutos tras los que un EN_PROCESO sin resultado se considera abandonado. */
const MINUTOS_EN_PROCESO_ABANDONADO = 5;

export function aEnvio(f: FilaEnvio): EnvioPush {
  return {
    idEnvio: f.id_envio,
    idNotificacion: f.id_notificacion,
    idUsuario: f.id_usuario,
    payload: f.payload,
    urgencia: f.urgencia,
    topic: f.topic,
    expiraEn: f.expira_en,
    estado: f.estado,
    intentos: f.intentos,
    causa: f.causa,
    entregadoEn: f.entregado_en,
  };
}

@Injectable()
export class PrismaEnviosPushRepository implements EnviosPushRepository {
  constructor(private readonly prisma: PrismaService) {}

  async crear(
    e: NuevoEnvioPush,
  ): Promise<{ creado: boolean; envio: EnvioPush }> {
    const payload = JSON.stringify(e.payload);
    const insertadas = await this.prisma.$queryRawUnsafe<FilaEnvio[]>(
      `INSERT INTO notificaciones.envios_push
         (id_notificacion, id_usuario, payload, urgencia, topic, expira_en, estado)
       VALUES ($1::uuid, $2::uuid, $3::jsonb, $4, $5,
               now() + make_interval(secs => $6::double precision),
               'EN_PROCESO')
       ON CONFLICT (id_notificacion) DO NOTHING
       RETURNING ${COLUMNAS_ENVIO}`,
      e.idNotificacion,
      e.idUsuario,
      payload,
      e.urgencia,
      e.topic,
      e.ttlSegundos,
    );
    if (insertadas.length > 0)
      return { creado: true, envio: aEnvio(insertadas[0]) };

    const existentes = await this.prisma.$queryRawUnsafe<FilaEnvio[]>(
      `SELECT ${COLUMNAS_ENVIO} FROM notificaciones.envios_push WHERE id_notificacion = $1::uuid`,
      e.idNotificacion,
    );
    return { creado: false, envio: aEnvio(existentes[0]) };
  }

  async intentarProtegido(
    envio: EnvioPush,
    ejecutar: (sosActivo: boolean) => Promise<ResultadoIntentoEnvio>,
  ): Promise<ResultadoIntentoEnvio> {
    // Solo la llamada al proveedor y su resultado quedan dentro de la transacción.
    // Las lecturas de suscripciones ocurren fuera para no ocupar otra conexión.
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT notificaciones.fn_bloquear_silencio(${envio.idUsuario}::uuid)`;
        const [silencio] = await tx.$queryRaw<
          { silenciado: boolean; es_estudiante: boolean }[]
        >`
          SELECT graduado AS silenciado, es_estudiante FROM notificaciones.fn_estado_usuario_motor(${envio.idUsuario}::uuid)`;
        if (!silencio)
          throw new Error('El destinatario del envío ya no existe.');
        if (silencio.silenciado) {
          await tx.$queryRaw`SELECT notificaciones.fn_cancelar_notificaciones_graduacion(${envio.idUsuario}::uuid)`;
        }
        const [actual] = await tx.$queryRaw<FilaEnvio[]>`
        SELECT id_envio,id_notificacion,id_usuario,payload,urgencia,topic,expira_en,estado::text AS estado,intentos,causa,entregado_en
        FROM notificaciones.envios_push WHERE id_envio=${envio.idEnvio}::uuid AND id_usuario=${envio.idUsuario}::uuid FOR UPDATE`;
        if (!actual) throw new Error('El envío reclamado ya no existe.');
        if (actual.estado !== 'EN_PROCESO') {
          return {
            estado: actual.estado,
            causa: actual.causa,
            intentos: actual.intentos,
            entregadoEn: actual.entregado_en,
            proximoIntentoEn: null,
            ultimoError: null,
          };
        }
        const r: ResultadoIntentoEnvio = silencio.silenciado
          ? {
              estado: 'CANCELADA',
              causa: CAUSA_GRADUACION_SIMBOLICA,
              intentos: actual.intentos,
              proximoIntentoEn: null,
              ultimoError: null,
              entregadoEn: null,
            }
          : await ejecutar(
              silencio.es_estudiante &&
                (await this.consultarBloqueoSos(tx, envio.idUsuario)),
            );
        await tx.$executeRaw`
      UPDATE notificaciones.envios_push SET
        estado = ${r.estado}::notificaciones.estado_envio_push_enum,
        intentos = ${r.intentos},
        proximo_intento_en = COALESCE(${r.proximoIntentoEn}::timestamptz, proximo_intento_en),
        causa = ${r.causa},
        ultimo_error = ${r.ultimoError},
        entregado_en = ${r.entregadoEn}::timestamptz
      WHERE id_envio = ${envio.idEnvio}::uuid
      `;
        return r;
      },
      { timeout: 30_000, maxWait: 15_000 },
    );
  }

  /** Última lectura de M03 en la misma conexión, inmediatamente antes del proveedor. */
  private async consultarBloqueoSos(
    tx: Prisma.TransactionClient,
    idUsuario: string,
  ): Promise<boolean> {
    await tx.$executeRaw`SAVEPOINT consulta_sos`;
    try {
      const estado = await consultarEstadoSos(tx, { id_usuario: idUsuario });
      const bloqueado =
        estado.en_curso !== false &&
        bloqueadoPorSos(estado, await leerMaximoBloqueoSos(tx));
      await tx.$executeRaw`RELEASE SAVEPOINT consulta_sos`;
      return bloqueado;
    } catch {
      // Una consulta fallida no autoriza el envío ni impide guardar PENDIENTE.
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT consulta_sos`;
      await tx.$executeRaw`RELEASE SAVEPOINT consulta_sos`;
      return true;
    }
  }

  async expirarVencidos(): Promise<number> {
    return await this.prisma.$executeRaw`
      UPDATE notificaciones.envios_push
      SET estado = 'EXPIRADA', causa = 'TTL_EXPIRADO_EN_REINTENTO'
      WHERE estado = 'PENDIENTE' AND expira_en <= now()
        AND NOT notificaciones.fn_usuario_silenciado(id_usuario)
        AND NOT EXISTS (
          SELECT 1 FROM notificaciones.motor_envios m
          JOIN notificaciones.historial h USING (id_notificacion)
          WHERE m.id_notificacion=envios_push.id_notificacion AND h.estado_entrega='PENDIENTE'
        )
    `;
  }

  async reclamarListos(limite: number): Promise<EnvioPush[]> {
    const filas = await this.prisma.$queryRawUnsafe<FilaEnvio[]>(
      `UPDATE notificaciones.envios_push SET estado = 'EN_PROCESO', proximo_intento_en = now()
       WHERE id_envio IN (
         SELECT id_envio FROM notificaciones.envios_push
         WHERE NOT EXISTS (SELECT 1 FROM notificaciones.motor_envios m WHERE m.id_notificacion=envios_push.id_notificacion)
           AND ((estado = 'PENDIENTE' AND proximo_intento_en <= now())
            OR (estado = 'EN_PROCESO'
                AND proximo_intento_en <= now() - make_interval(mins => $2::int)))
         ORDER BY proximo_intento_en
         LIMIT $1::int
         FOR UPDATE SKIP LOCKED)
       RETURNING ${COLUMNAS_ENVIO}`,
      limite,
      MINUTOS_EN_PROCESO_ABANDONADO,
    );
    return filas.map(aEnvio);
  }
}
