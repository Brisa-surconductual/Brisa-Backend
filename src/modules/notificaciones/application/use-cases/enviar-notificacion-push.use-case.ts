import { Injectable, Logger } from '@nestjs/common';
import { CAUSA_OPT_OUT_ACTIVO } from '../../domain/enums/causa-notificacion.enum';
import { construirNotificacion } from '../../domain/policies/notificacion.policy';
import { decidirReintento } from '../../domain/policies/politica-reintentos';
import { WebPushPort } from '../../domain/ports/web-push.port';
import type { ResultadoWebPush } from '../../domain/ports/web-push.port';
import type {
  CausaEnvioPush,
  EnvioPush,
  ResultadoEnvioPush,
  ResultadoIntentoEnvio,
  SolicitudEnvioPush,
  SuscripcionPush,
} from '../../domain/push.types';
import { EnviosPushRepository } from '../../domain/repositories/envios-push.repository';
import { OptOutNotificacionesRepository } from '../../domain/repositories/opt-out-notificaciones.repository';
import { SuscripcionesPushRepository } from '../../domain/repositories/suscripciones-push.repository';
import { ConfiguracionPush } from '../ports/configuracion-push';

/** Límite del servicio push es 4096 bytes; se deja margen por el cifrado. */
const BYTES_MAXIMOS_PAYLOAD = 3500;

/**
 * Única entrada para enviar una notificación, de cualquier tipo.
 *
 * RF-94 (parte técnica): intenta entregar una notificación a todos los
 * dispositivos del usuario, con TTL, reintentos con retroceso exponencial e
 * idempotencia por id_notificacion. No evalúa límites, franjas ni contenido
 * (eso es de los módulos que lo invocan) ni escribe el historial de RF-95.
 */
@Injectable()
export class EnviarNotificacionPushUseCase {
  private readonly logger = new Logger(EnviarNotificacionPushUseCase.name);

  constructor(
    private readonly envios: EnviosPushRepository,
    private readonly suscripciones: SuscripcionesPushRepository,
    private readonly webPush: WebPushPort,
    private readonly configuracion: ConfiguracionPush,
    private readonly optOut: OptOutNotificacionesRepository,
  ) {}

  async execute(solicitud: SolicitudEnvioPush): Promise<ResultadoEnvioPush> {
    if (solicitud.ttlSegundos <= 0) {
      return resultado(solicitud.idNotificacion, {
        estado: 'EXPIRADA',
        causa: 'TTL_EXPIRADO_EN_INVOCACION',
        intentos: 0,
      });
    }
    if (!payloadValido(solicitud)) {
      return resultado(solicitud.idNotificacion, {
        estado: 'FALLIDA',
        causa: 'PAYLOAD_INVALIDO',
        intentos: 0,
      });
    }

    const { creado, envio } = await this.envios.crear({
      idNotificacion: solicitud.idNotificacion,
      idUsuario: solicitud.idUsuario,
      payload: solicitud.payload,
      urgencia: solicitud.urgencia ?? 'normal',
      topic: solicitud.topic ?? null,
      ttlSegundos: solicitud.ttlSegundos,
    });
    // Invocación repetida: se devuelve el estado actual sin enviar otra vez.
    if (!creado) return aResultado(envio);

    return aResultado(await this.intentar(envio, solicitud.tokenMotor));
  }

  /** Ejecuta un intento de un envío ya reclamado (EN_PROCESO) y guarda el resultado. */
  async intentar(envio: EnvioPush, tokenMotor?: string): Promise<EnvioPush> {
    if (envio.estado !== 'EN_PROCESO') return envio;
    const vigente = envio.expiraEn.getTime() - Date.now() >= 1000;
    const apagada =
      vigente &&
      (await this.optOut.desactivadas([envio.idUsuario])).has(envio.idUsuario);
    const disponible = vigente && !apagada && this.webPush.disponible();
    const suscripciones = disponible
      ? await this.suscripciones.listarDeUsuario(envio.idUsuario)
      : [];
    const expiradas: string[] = [];
    const resultadoIntento = await this.envios.intentarProtegido(
      envio,
      (gestionado) =>
        this.ejecutarIntento(
          envio,
          apagada,
          disponible,
          suscripciones,
          expiradas,
          gestionado,
        ),
      tokenMotor,
    );
    await Promise.all(
      expiradas.map((endpoint) =>
        this.suscripciones.eliminarPorEndpoint(endpoint),
      ),
    );
    return {
      ...envio,
      estado: resultadoIntento.estado,
      intentos: resultadoIntento.intentos,
      causa: resultadoIntento.causa,
      entregadoEn: resultadoIntento.entregadoEn,
    };
  }

  private async ejecutarIntento(
    envio: EnvioPush,
    apagada: boolean,
    disponible: boolean,
    suscripciones: SuscripcionPush[],
    expiradas: string[],
    gestionado: boolean,
  ): Promise<ResultadoIntentoEnvio> {
    const intentos = envio.intentos + 1;
    const segundosRestantes = Math.floor(
      (envio.expiraEn.getTime() - Date.now()) / 1000,
    );
    const final = (
      estado: ResultadoIntentoEnvio['estado'],
      causa: CausaEnvioPush | null,
      ultimoError: string | null = null,
    ): ResultadoIntentoEnvio => ({
      estado,
      intentos,
      proximoIntentoEn: null,
      causa,
      ultimoError,
      entregadoEn: null,
    });

    if (segundosRestantes <= 0) {
      return final('EXPIRADA', 'TTL_EXPIRADO_EN_REINTENTO');
    }
    // RF-96: con las notificaciones desactivadas no sale nada, tampoco en reintentos.
    if (apagada) {
      return final('CANCELADA', CAUSA_OPT_OUT_ACTIVO);
    }
    if (!disponible) {
      return final('FALLIDA', 'PUSH_NO_CONFIGURADO');
    }
    if (suscripciones.length === 0) {
      return final('FALLIDA', 'SUSCRIPCION_NO_REGISTRADA');
    }

    const mensaje = {
      cuerpo: JSON.stringify(
        construirNotificacion(envio.idNotificacion, envio.payload),
      ),
      ttlSegundos: segundosRestantes,
      urgencia: envio.urgencia,
      topic: envio.topic ?? envio.idNotificacion.replaceAll('-', ''),
    };
    const respuestas: ResultadoWebPush[] = await Promise.all(
      suscripciones.map((suscripcion) =>
        this.webPush
          .enviar(suscripcion, mensaje)
          .catch((error: unknown): ResultadoWebPush => ({
            tipo: 'TRANSITORIO',
            detalle: String(error),
          })),
      ),
    );

    // Las suscripciones que el servicio push dio de baja se eliminan.
    respuestas.forEach((respuesta, i) => {
      if (respuesta.tipo === 'SUSCRIPCION_EXPIRADA')
        expiradas.push(suscripciones[i].endpoint);
    });

    // ENTREGADA = al menos un servicio push aceptó la notificación.
    if (respuestas.some(({ tipo }) => tipo === 'ACEPTADA')) {
      return { ...final('ENTREGADA', null), entregadoEn: new Date() };
    }

    const transitorio = respuestas.find(
      (r): r is Extract<ResultadoWebPush, { tipo: 'TRANSITORIO' }> =>
        r.tipo === 'TRANSITORIO',
    );
    if (transitorio) {
      if (gestionado) {
        const base = this.configuracion.reintentos().retardoBaseSegundos;
        // RF-97: la vigencia individual, no un límite técnico de cuatro intentos, gobierna la cola.
        const retardo = Math.min(
          Math.max(base, 900),
          base * 2 ** Math.min(intentos - 1, 20),
        );
        return {
          estado: 'PENDIENTE',
          intentos,
          causa: null,
          ultimoError: transitorio.detalle.slice(0, 500),
          entregadoEn: null,
          proximoIntentoEn: new Date(
            Math.min(envio.expiraEn.getTime(), Date.now() + retardo * 1000),
          ),
        };
      }
      const decision = decidirReintento(
        intentos,
        segundosRestantes,
        this.configuracion.reintentos(),
      );
      if (decision.tipo === 'REINTENTAR') {
        return {
          estado: 'PENDIENTE',
          intentos,
          proximoIntentoEn: new Date(
            Date.now() + decision.retardoSegundos * 1000,
          ),
          causa: null,
          ultimoError: transitorio.detalle.slice(0, 500),
          entregadoEn: null,
        };
      }
      return decision.tipo === 'TTL_INSUFICIENTE'
        ? final('EXPIRADA', 'TTL_EXPIRADO_EN_REINTENTO', transitorio.detalle)
        : final('FALLIDA', 'MAX_REINTENTOS_ALCANZADO', transitorio.detalle);
    }

    const rechazada = respuestas.find(
      (r): r is Extract<ResultadoWebPush, { tipo: 'RECHAZADA' }> =>
        r.tipo === 'RECHAZADA',
    );
    if (rechazada) {
      this.logger.warn(
        `El servicio push rechazó el envío: ${rechazada.detalle}`,
      );
      return final('FALLIDA', 'PUSH_RECHAZADO', rechazada.detalle);
    }
    // Todas las suscripciones habían expirado y ya se eliminaron.
    return final('FALLIDA', 'SUSCRIPCION_INVALIDA');
  }
}

function payloadValido({ payload }: SolicitudEnvioPush): boolean {
  if (!payload.cuerpo?.trim()) return false;
  return Buffer.byteLength(JSON.stringify(payload)) <= BYTES_MAXIMOS_PAYLOAD;
}

function resultado(
  idNotificacion: string,
  datos: Pick<ResultadoEnvioPush, 'estado' | 'causa' | 'intentos'>,
): ResultadoEnvioPush {
  return { idNotificacion, entregadoEn: null, ...datos };
}

function aResultado(envio: EnvioPush): ResultadoEnvioPush {
  return {
    idNotificacion: envio.idNotificacion,
    estado: envio.estado,
    causa: envio.causa,
    intentos: envio.intentos,
    entregadoEn: envio.entregadoEn,
  };
}
