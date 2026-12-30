import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { EstadoSosPort } from '../../chat/application/ports/estado-sos.port';
import {
  bloqueadoPorSos,
  proximaRevisionSos,
} from '../domain/policies/bloqueo-sos.policy';
import {
  CAUSA_GRADUACION_SIMBOLICA,
  CAUSA_OPT_OUT_ACTIVO,
} from '../domain/enums/causa-notificacion.enum';
import { leerMaximoBloqueoSos } from './prisma-parametros-notificacion.repository';
import {
  autorizarEntregaMotor,
  resultadoProteccion,
} from './persistence/autorizar-entrega-motor';
import { UltimaConfiguracionValidaService } from '../application/services/ultima-configuracion-valida.service';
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

const OPCIONES_TRANSACCION = { timeout: 30000, maxWait: 15000 };

/** Resultado ya decidido, o petición en curso que se espera sin transacción. */
type SalidaDespacho =
  | { resultado: ResultadoIntentoEnvio }
  | { enCurso: Promise<ResultadoIntentoEnvio> };

function resultadoGuardado(f: FilaEnvio): ResultadoIntentoEnvio {
  return {
    estado: f.estado,
    intentos: f.intentos,
    causa: f.causa,
    entregadoEn: f.entregado_en,
    proximoIntentoEn: null,
    ultimoError: null,
  };
}

@Injectable()
export class PrismaEnviosPushRepository implements EnviosPushRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly estadoSos: EstadoSosPort,
    private readonly configuracion: UltimaConfiguracionValidaService,
  ) {}

  async crear(
    e: NuevoEnvioPush,
  ): Promise<{ creado: boolean; envio: EnvioPush }> {
    const payload = JSON.stringify(e.payload);
    const insertadas = await this.prisma.$queryRawUnsafe<FilaEnvio[]>(
      `INSERT INTO notificaciones.envios_push
         (id_notificacion, id_usuario, payload, urgencia, topic, expira_en, estado)
       VALUES ($1::uuid, $2::uuid, $3::jsonb, $4, $5,
               LEAST(now() + make_interval(secs => $6::double precision),
                 (SELECT expira_en FROM notificaciones.motor_envios WHERE id_notificacion=$1::uuid)),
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

  /**
   * Dos transacciones cortas: la primera autoriza y lanza el push; la segunda
   * guarda la respuesta. Ninguna espera al proveedor.
   */
  async intentarProtegido(
    envio: EnvioPush,
    ejecutar: (gestionado: boolean) => Promise<ResultadoIntentoEnvio>,
    tokenMotor?: string,
  ): Promise<ResultadoIntentoEnvio> {
    // Se confirma antes de enviar: si el proceso cae, el resultado queda incierto.
    const [marcada] = await this.prisma.$queryRaw<
      { marca: string }[]
    >`UPDATE notificaciones.envios_push SET despacho_iniciado_en=clock_timestamp() WHERE id_envio=${envio.idEnvio}::uuid AND estado='EN_PROCESO' AND despacho_iniciado_en IS NULL RETURNING despacho_iniciado_en::text AS marca`;
    const marca = marcada?.marca;
    let invocado = false;
    try {
      const salida = await this.prisma.$transaction(
        async (tx): Promise<SalidaDespacho> => {
          const silencio = await this.bloquearDestinatario(tx, envio.idUsuario);
          if (silencio.silenciado)
            await tx.$queryRaw`SELECT notificaciones.fn_cancelar_notificaciones_graduacion(${envio.idUsuario}::uuid)`;
          const actual = await this.bloquearEnvio(tx, envio);
          if (!marca || actual.estado !== 'EN_PROCESO')
            return { resultado: resultadoGuardado(actual) };
          const autorizacion = await autorizarEntregaMotor(
            tx,
            aEnvio(actual),
            this.configuracion,
            tokenMotor,
          );
          let salida: SalidaDespacho;
          if (autorizacion.rechazo) {
            salida = { resultado: autorizacion.rechazo };
          } else {
            const lanzar = (): SalidaDespacho => {
              invocado = true;
              const enCurso = ejecutar(autorizacion.gestionado);
              // Se espera fuera de la transacción; aquí solo se evita un rechazo sin manejar.
              void enCurso.catch(() => undefined);
              // Envuelta: una promesa devuelta sin envolver se esperaría aquí.
              return { enCurso };
            };
            salida = silencio.es_estudiante
              ? await this.entregarSiSosPermite(tx, aEnvio(actual), lanzar)
              : lanzar();
          }
          if ('resultado' in salida)
            await this.guardarResultado(tx, envio.idEnvio, salida.resultado);
          return salida;
        },
        OPCIONES_TRANSACCION,
      );
      if ('resultado' in salida) return salida.resultado;
      return await this.registrarRespuesta(envio, marca, await salida.enCurso);
    } catch (error) {
      if (marca && !invocado)
        await this.prisma
          .$executeRaw`UPDATE notificaciones.envios_push SET despacho_iniciado_en=NULL,estado='PENDIENTE',proximo_intento_en=clock_timestamp()+interval '15 seconds' WHERE id_envio=${envio.idEnvio}::uuid AND estado='EN_PROCESO'`;
      throw error;
    }
  }

  /** Guarda la respuesta del proveedor solo si el envío sigue siendo de este intento. */
  private registrarRespuesta(
    envio: EnvioPush,
    marca: string,
    respuesta: ResultadoIntentoEnvio,
  ): Promise<ResultadoIntentoEnvio> {
    return this.prisma.$transaction(async (tx) => {
      const { silenciado } = await this.bloquearDestinatario(
        tx,
        envio.idUsuario,
      );
      const actual = await this.bloquearEnvio(tx, envio, marca);
      if (actual.estado !== 'EN_PROCESO' || !actual.propio)
        return resultadoGuardado(actual);
      let resultado = respuesta;
      // RF-96/RF-171: lo que cambió durante el envío impide el reintento.
      if (resultado.estado === 'PENDIENTE') {
        // Un cambio posterior a la marca implica que estuvo desactivada.
        const [preferencia] = await tx.$queryRaw<
          { desactivo: boolean }[]
        >`SELECT EXISTS(SELECT 1 FROM notificaciones.preferencias_usuario WHERE id_usuario=${envio.idUsuario}::uuid AND (activas=false OR actualizado_en>=${marca}::timestamptz)) AS desactivo`;
        const causa = silenciado
          ? CAUSA_GRADUACION_SIMBOLICA
          : preferencia.desactivo
            ? CAUSA_OPT_OUT_ACTIVO
            : null;
        if (causa)
          resultado = {
            ...resultado,
            estado: 'CANCELADA',
            causa,
            proximoIntentoEn: null,
          };
      }
      await this.guardarResultado(tx, envio.idEnvio, resultado);
      return resultado;
    }, OPCIONES_TRANSACCION);
  }

  /** Candado compartido con RF-96 y RF-171, hasta el final de la transacción. */
  private async bloquearDestinatario(
    tx: Prisma.TransactionClient,
    idUsuario: string,
  ): Promise<{ silenciado: boolean; es_estudiante: boolean }> {
    await tx.$queryRaw`SELECT notificaciones.fn_bloquear_entrega_motor(${idUsuario}::uuid)`;
    const [silencio] = await tx.$queryRaw<
      { silenciado: boolean; es_estudiante: boolean }[]
    >`SELECT graduado AS silenciado, es_estudiante FROM notificaciones.fn_estado_usuario_motor(${idUsuario}::uuid)`;
    if (!silencio) throw new Error('El destinatario del envío ya no existe.');
    return silencio;
  }

  private async bloquearEnvio(
    tx: Prisma.TransactionClient,
    envio: EnvioPush,
    marca: string | null = null,
  ): Promise<FilaEnvio & { propio: boolean | null }> {
    const [actual] = await tx.$queryRaw<
      (FilaEnvio & { propio: boolean | null })[]
    >`SELECT id_envio,id_notificacion,id_usuario,payload,urgencia,topic,expira_en,estado::text AS estado,intentos,causa,entregado_en,despacho_iniciado_en=${marca}::timestamptz AS propio FROM notificaciones.envios_push WHERE id_envio=${envio.idEnvio}::uuid AND id_usuario=${envio.idUsuario}::uuid FOR UPDATE`;
    if (!actual) throw new Error('El envío reclamado ya no existe.');
    return actual;
  }

  private async guardarResultado(
    tx: Prisma.TransactionClient,
    idEnvio: string,
    r: ResultadoIntentoEnvio,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE notificaciones.envios_push SET
        estado = ${r.estado}::notificaciones.estado_envio_push_enum,
        intentos = ${r.intentos},
        proximo_intento_en = COALESCE(${r.proximoIntentoEn}::timestamptz, proximo_intento_en),
        causa = ${r.causa},
        ultimo_error = ${r.ultimoError},
        entregado_en = ${r.entregadoEn}::timestamptz,
        despacho_iniciado_en=NULL
      WHERE id_envio = ${idEnvio}::uuid
    `;
  }

  /** Mantiene la exclusión de M03 hasta iniciar la petición, sin esperar a la red. */
  private async entregarSiSosPermite(
    tx: Prisma.TransactionClient,
    envio: EnvioPush,
    lanzar: () => SalidaDespacho,
  ): Promise<SalidaDespacho> {
    await tx.$executeRaw`SAVEPOINT despacho_sos`;
    try {
      if (await this.consultarBloqueoSos(tx, envio.idUsuario))
        return {
          resultado: resultadoProteccion(
            envio,
            'PENDIENTE',
            'SOS_ACTIVO',
            proximaRevisionSos(envio.expiraEn),
          ),
        };
      return lanzar();
    } finally {
      // El candado de M03 se libera una vez iniciada la petición.
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT despacho_sos`;
      await tx.$executeRaw`RELEASE SAVEPOINT despacho_sos`;
    }
  }

  /** Última lectura de M03 en la misma conexión, inmediatamente antes del proveedor. */
  private async consultarBloqueoSos(
    tx: Prisma.TransactionClient,
    idUsuario: string,
  ): Promise<boolean> {
    await tx.$executeRaw`SAVEPOINT consulta_sos`;
    try {
      // Si una activación ya comenzó, se difiere la entrega sin esperar a que
      // acabe su transacción.
      const estado = await this.estadoSos.consultarExcluyendoActivacion(
        { id_usuario: idUsuario },
        tx,
      );
      const bloqueado =
        estado === null ||
        (estado.en_curso !== false &&
          bloqueadoPorSos(estado, await leerMaximoBloqueoSos(tx)));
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
      `UPDATE notificaciones.envios_push SET
       estado = CASE WHEN despacho_iniciado_en IS NOT NULL THEN 'FALLIDA'::notificaciones.estado_envio_push_enum ELSE 'EN_PROCESO'::notificaciones.estado_envio_push_enum END,
       causa=CASE WHEN despacho_iniciado_en IS NOT NULL THEN 'SERVICIO_PUSH_NO_DISPONIBLE' ELSE causa END,
       ultimo_error=CASE WHEN despacho_iniciado_en IS NOT NULL THEN 'RESULTADO_ENTREGA_INCIERTO' ELSE ultimo_error END,
       proximo_intento_en = now()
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
