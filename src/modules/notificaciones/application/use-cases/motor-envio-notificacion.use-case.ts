import { Injectable, Logger } from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import { randomInt, randomUUID } from 'node:crypto';
import { EVENTOS_NOTIFICACION } from '../../domain/enums/evento-notificacion.enum';
import {
  CAUSA_GRADUACION_SIMBOLICA,
  CAUSA_SOS_ACTIVO,
  CAUSA_OPT_OUT_ACTIVO,
  CAUSA_SIN_MENSAJE_DISPONIBLE,
  CAUSA_SERVICIO_PUSH_NO_DISPONIBLE,
} from '../../domain/enums/causa-notificacion.enum';
import { HistorialDatosInvalidosException } from '../../domain/exceptions/historial-datos-invalidos.exception';
import { TIPOS_MENSAJE, type TipoMensaje } from '../../domain/mensajes.types';
import {
  PRIORIDAD_MENSAJE,
  type ResultadoMotorEnvio,
  type SolicitudMotorEnvio,
  type SolicitudMotorPersistida,
} from '../../domain/motor-envio.types';
import type { ParametrosNotificacion } from '../../domain/parametros.types';
import { validarNuevaNotificacion } from '../../domain/policies/historial-notificacion.policy';
import {
  causaVigencia,
  diaColombia,
  evaluarReglasEnvio,
  ventanaHabilitada,
  vigenciaEvento,
} from '../../domain/policies/motor-envio.policy';
import { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';
import {
  MotorEnvioRepository,
  SolicitudMotorNoPersistidaException,
} from '../../domain/repositories/motor-envio.repository';
import { OptOutNotificacionesRepository } from '../../domain/repositories/opt-out-notificaciones.repository';
import type { EnvioPush } from '../../domain/push.types';
import { ActualizarEstadoNotificacionUseCase } from './actualizar-estado-notificacion.use-case';
import { EnviarNotificacionPushUseCase } from './enviar-notificacion-push.use-case';
import { GestionarParametrosNotificacionUseCase } from './gestionar-parametros-notificacion.use-case';
import { SeleccionarMensajeUseCase } from './seleccionar-mensaje.use-case';
import { SincronizarHistorialEnvioUseCase } from './sincronizar-historial-envio.use-case';
import { BloqueoSosService } from '../services/bloqueo-sos.service';
import { proximaRevisionSos } from '../../domain/policies/bloqueo-sos.policy';
import { UltimaConfiguracionValidaService } from '../services/ultima-configuracion-valida.service';
import {
  ejecutarConTope,
  ENVIOS_SIMULTANEOS,
} from '../support/ejecutar-con-tope';

const REEVALUACION_MS = 15_000;
const DESTINOS_ESTUDIANTE = ['CHAT', 'DIARIO', 'GAMIFICACION'];

/** RF-87/88/89/97: coordina el flujo de estudiantes. RF-172 conserva su propia ruta. */
@Injectable()
export class MotorEnvioNotificacionUseCase {
  private readonly logger = new Logger(MotorEnvioNotificacionUseCase.name);

  constructor(
    private readonly motor: MotorEnvioRepository,
    private readonly historial: HistorialNotificacionesRepository,
    private readonly optOut: OptOutNotificacionesRepository,
    private readonly parametros: GestionarParametrosNotificacionUseCase,
    private readonly seleccionar: SeleccionarMensajeUseCase,
    private readonly enviar: EnviarNotificacionPushUseCase,
    private readonly actualizar: ActualizarEstadoNotificacionUseCase,
    private readonly sincronizar: SincronizarHistorialEnvioUseCase,
    private readonly bloqueoSos: BloqueoSosService,
    private readonly configuracion: UltimaConfiguracionValidaService,
  ) {}

  async execute(entrada: SolicitudMotorEnvio): Promise<ResultadoMotorEnvio> {
    const resultado = await this.procesarEntrada(entrada, false);
    if (!resultado)
      throw new SolicitudMotorNoPersistidaException(
        new Error('No se registró el evento puntual.'),
      );
    return resultado;
  }

  /** Los ciclos programados omiten al graduado sin generar historial. */
  executeProgramado(
    entrada: SolicitudMotorEnvio,
  ): Promise<ResultadoMotorEnvio | null> {
    return this.procesarEntrada(entrada, true);
  }

  private async procesarEntrada(
    entrada: SolicitudMotorEnvio,
    programado: boolean,
  ): Promise<ResultadoMotorEnvio | null> {
    const ahora = new Date();
    const ocurrido = new Date(entrada?.ocurrido_en);
    const evento = EVENTOS_NOTIFICACION[entrada?.evento];
    if (
      !isUUID(entrada?.id_usuario) ||
      !TIPOS_MENSAJE.includes(entrada.tipo_mensaje) ||
      evento?.destinatario !== 'ESTUDIANTE' ||
      evento.tipo !== entrada.tipo_mensaje ||
      typeof entrada.id_evento !== 'string' ||
      !entrada.id_evento.trim() ||
      entrada.id_evento.trim().length > 64 ||
      !DESTINOS_ESTUDIANTE.includes(entrada.destino) ||
      !isISO8601(entrada.ocurrido_en, { strict: true }) ||
      !/(?:Z|[+-]\d{2}:\d{2})$/.test(entrada.ocurrido_en) ||
      ocurrido > ahora
    ) {
      throw new HistorialDatosInvalidosException('SOLICITUD_MOTOR_INVALIDA');
    }
    const estado = await this.motor.estadoDestinatario(entrada.id_usuario);
    if (!estado?.esEstudiante)
      throw new HistorialDatosInvalidosException('DESTINATARIO_MOTOR_INVALIDO');
    let causa: string | null = null;
    if (estado.graduado && programado) return null;
    if (estado.graduado) causa = CAUSA_GRADUACION_SIMBOLICA;
    else if (
      (await this.optOut.desactivadas([entrada.id_usuario])).has(
        entrada.id_usuario,
      )
    )
      causa = CAUSA_OPT_OUT_ACTIVO;
    else if (!estado.activo) causa = 'USUARIO_INACTIVO';

    const horas = await this.obtenerVigencia(entrada.tipo_mensaje);
    const nueva = {
      idNotificacion: randomUUID(),
      idUsuario: entrada.id_usuario,
      rolDestinatario: 'ESTUDIANTE' as const,
      tipoMensaje: entrada.tipo_mensaje,
      idMensaje: null,
      texto: '',
      evento: entrada.evento,
      idEvento: entrada.id_evento.trim(),
      destino: entrada.destino,
      estadoEntrega: causa ? ('NO_ENVIADA' as const) : ('PENDIENTE' as const),
      causa,
    };
    validarNuevaNotificacion(nueva);
    const id = await this.motor.registrar(
      nueva,
      ocurrido,
      vigenciaEvento(entrada.tipo_mensaje, ocurrido, horas, ahora),
      PRIORIDAD_MENSAJE[entrada.tipo_mensaje],
      programado,
    );
    if (!id) return null;
    await this.procesarUsuario(entrada.id_usuario);
    const historial = await this.historial.buscarPorId(id);
    if (!historial)
      throw new SolicitudMotorNoPersistidaException(
        new Error('No existe el historial de la solicitud registrada.'),
      );
    return {
      id_notificacion: id,
      estado_entrega: historial.estadoEntrega,
      causa: historial.causa,
    };
  }

  async procesarPendientes(limite = 50): Promise<number> {
    const ids = await this.motor.usuariosListos(limite);
    const resultados = await ejecutarConTope(ids, ENVIOS_SIMULTANEOS, (id) =>
      this.procesarUsuario(id),
    );
    return resultados.filter((r) => r.status === 'fulfilled' && r.value).length;
  }

  private async procesarUsuario(idUsuario: string): Promise<boolean> {
    const token = randomUUID();
    if (!(await this.motor.reclamarUsuario(idUsuario, token))) return false;
    try {
      const solicitud = await this.motor.siguiente(idUsuario);
      if (!solicitud) return false;
      try {
        await this.procesar(solicitud, token);
      } catch {
        this.logger.warn(
          'No fue posible procesar una solicitud del motor de notificaciones.',
        );
        await this.motor.aplazar(
          solicitud.historial.idNotificacion,
          this.revision(solicitud.expiraEn),
          CAUSA_SERVICIO_PUSH_NO_DISPONIBLE,
        );
      }
      return true;
    } finally {
      await this.motor.liberarUsuario(idUsuario, token);
    }
  }

  private async procesar(
    s: SolicitudMotorPersistida,
    token: string,
  ): Promise<void> {
    const h = s.historial;
    const id = h.idNotificacion;
    const envio = await this.motor.envio(id);
    // Si el proceso anterior cayó después del push, se concilia antes de otra entrega.
    if (
      envio &&
      envio.estado !== 'PENDIENTE' &&
      envio.estado !== 'EN_PROCESO'
    ) {
      await this.sincronizar.execute(envio);
      return;
    }
    if (envio?.enCamino) return this.resolverEnCamino(s);
    const ahora = new Date();
    const estado = await this.motor.estadoDestinatario(h.idUsuario);
    if (estado?.graduado) return this.motor.cancelarPorGraduacion(h.idUsuario);
    if ((await this.optOut.desactivadas([h.idUsuario])).has(h.idUsuario))
      return this.terminar(s, 'CANCELADA', CAUSA_OPT_OUT_ACTIVO);
    if (!estado?.activo || !estado.esEstudiante)
      return this.terminar(s, 'NO_ENVIADA', 'USUARIO_INACTIVO');
    if (ahora >= s.expiraEn)
      return this.terminar(s, 'EXPIRADA', causaVigencia(ahora, s.creadoEn));
    if (await this.bloqueoSos.bloqueado(h.idUsuario))
      return this.motor.aplazar(
        id,
        proximaRevisionSos(s.expiraEn),
        CAUSA_SOS_ACTIVO,
      );

    const parametros = await this.obtenerParametros();
    if (!parametros)
      return this.motor.aplazar(
        id,
        this.revision(s.expiraEn),
        'FRANJA_HORARIA',
      );
    const reglas = await evaluarReglasEnvio(
      ahora,
      s.expiraEn,
      parametros,
      (dia, limite) =>
        this.motor.resumenCupo(h.idUsuario, dia.inicio, dia.fin, id, limite),
    );
    if (reglas.bloqueo === 'FRANJA_HORARIA')
      return this.motor.aplazar(
        id,
        reglas.proximaVentana ?? s.expiraEn,
        'FRANJA_HORARIA',
      );
    if (reglas.bloqueo === 'LIMITE_DIARIO') {
      if (!envio && !s.reservadoEn)
        return this.terminar(s, 'NO_ENVIADA', 'LIMITE_DIARIO');
      const siguiente = ventanaHabilitada(
        reglas.dia.fin,
        s.expiraEn,
        parametros.FRANJAS_HORARIAS,
      );
      return this.motor.aplazar(
        id,
        siguiente?.fecha ?? s.expiraEn,
        'LIMITE_DIARIO',
      );
    }
    if (reglas.bloqueo === 'INTERVALO_MINIMO') {
      const siguiente = ventanaHabilitada(
        reglas.disponibleEn,
        s.expiraEn,
        parametros.FRANJAS_HORARIAS,
      );
      if (!siguiente) return this.terminar(s, 'NO_ENVIADA', 'INTERVALO_MINIMO');
      return this.motor.aplazar(
        id,
        siguiente?.fecha ?? s.expiraEn,
        'INTERVALO_MINIMO',
      );
    }
    const { dia, ventana } = reglas;
    if (
      envio &&
      envio.estado === 'PENDIENTE' &&
      envio.proximoIntentoEn > ahora
    ) {
      return this.motor.aplazar(
        id,
        new Date(
          Math.min(envio.proximoIntentoEn.getTime(), s.expiraEn.getTime()),
        ),
        envio.causa === CAUSA_SOS_ACTIVO
          ? CAUSA_SOS_ACTIVO
          : CAUSA_SERVICIO_PUSH_NO_DISPONIBLE,
      );
    }
    let texto = h.texto;
    if (!h.idMensaje) {
      const elegido = await this.seleccionar.execute({
        id_usuario: h.idUsuario,
        tipo_mensaje: h.tipoMensaje as TipoMensaje,
        momento: ventana.momento,
        fin_de_semana: ventana.finDeSemana,
      });
      if (elegido.id_mensaje === null)
        return this.terminar(s, 'NO_ENVIADA', CAUSA_SIN_MENSAJE_DISPONIBLE);
      if (
        !(await this.motor.seleccionar(id, elegido.id_mensaje, elegido.texto))
      )
        return;
      texto = elegido.texto;
    }
    if (!(await this.motor.reservar(id, h.idUsuario, token))) return;
    // Verificar de nuevo después de seleccionar: cambios de graduación/SOS y el cierre de franja.
    const instante = new Date();
    const vigente = await this.motor.estadoDestinatario(h.idUsuario);
    if (vigente?.graduado) return this.motor.cancelarPorGraduacion(h.idUsuario);
    if ((await this.optOut.desactivadas([h.idUsuario])).has(h.idUsuario))
      return this.terminar(s, 'CANCELADA', CAUSA_OPT_OUT_ACTIVO);
    if (!vigente?.activo || !vigente.esEstudiante)
      return this.terminar(s, 'NO_ENVIADA', 'USUARIO_INACTIVO');
    if (await this.bloqueoSos.bloqueado(h.idUsuario))
      return this.motor.aplazar(
        id,
        proximaRevisionSos(s.expiraEn),
        CAUSA_SOS_ACTIVO,
      );
    const ttl = Math.floor((s.expiraEn.getTime() - instante.getTime()) / 1000);
    if (ttl <= 0)
      return this.terminar(s, 'EXPIRADA', causaVigencia(instante, s.creadoEn));
    const actual = ventanaHabilitada(
      instante,
      s.expiraEn,
      parametros.FRANJAS_HORARIAS,
    );
    if (
      !actual ||
      actual.fecha > instante ||
      diaColombia(instante).inicio.getTime() !== dia.inicio.getTime()
    )
      return this.motor.aplazar(
        id,
        actual?.fecha ?? s.expiraEn,
        'FRANJA_HORARIA',
      );
    if (!(await this.motor.vigenteReclamo(h.idUsuario, token))) return;
    if (envio) {
      const reclamado = await this.motor.reclamarEnvio(id);
      if (!reclamado)
        return this.motor.aplazar(
          id,
          this.revision(s.expiraEn),
          CAUSA_SERVICIO_PUSH_NO_DISPONIBLE,
        );
      const resultado = await this.enviar.intentar(reclamado, token);
      await this.procesarResultado(s, resultado);
    } else {
      const resultado = await this.enviar.execute({
        idNotificacion: id,
        idUsuario: h.idUsuario,
        payload: { cuerpo: texto, destino: h.destino ?? undefined },
        ttlSegundos: ttl,
        tokenMotor: token,
        urgencia: h.tipoMensaje === 'PREVENCION_RECAIDA' ? 'high' : 'normal',
      });
      await this.procesarResultado(s, resultado);
    }
  }

  /**
   * Una petición iniciada sin resultado no se cancela ni se repite. Cuando se
   * da por abandonada queda FALLIDA (resultado incierto).
   */
  private async resolverEnCamino(s: SolicitudMotorPersistida): Promise<void> {
    const { idNotificacion, idUsuario } = s.historial;
    const abandonado = await this.motor.reclamarEnvio(idNotificacion);
    if (abandonado) return this.sincronizar.execute(abandonado);
    // Las demás solicitudes del graduado sí se cancelan sin esperar a esta.
    if ((await this.motor.estadoDestinatario(idUsuario))?.graduado)
      await this.motor.cancelarPorGraduacion(idUsuario);
    await this.motor.aplazar(
      idNotificacion,
      this.revision(s.expiraEn),
      CAUSA_SERVICIO_PUSH_NO_DISPONIBLE,
    );
  }

  private async procesarResultado(
    s: SolicitudMotorPersistida,
    resultado: Pick<
      EnvioPush,
      'idNotificacion' | 'estado' | 'causa' | 'entregadoEn'
    >,
  ): Promise<void> {
    await this.sincronizar.execute(resultado);
    if (resultado.estado === 'PENDIENTE' || resultado.estado === 'EN_PROCESO') {
      if (
        resultado.causa &&
        [
          'LIMITE_DIARIO',
          'INTERVALO_MINIMO',
          'FRANJA_HORARIA',
          'SOS_ACTIVO',
        ].includes(resultado.causa)
      ) {
        return this.motor.aplazar(
          resultado.idNotificacion,
          this.revision(s.expiraEn),
          resultado.causa,
        );
      }
      const envio = await this.motor.envio(resultado.idNotificacion);
      const base =
        envio?.proximoIntentoEn.getTime() ?? Date.now() + REEVALUACION_MS;
      const margen = Math.min(
        30000,
        Math.max(1, Math.floor((base - Date.now()) / 5)),
      );
      await this.motor.aplazar(
        resultado.idNotificacion,
        new Date(Math.min(base + randomInt(margen), s.expiraEn.getTime())),
        CAUSA_SERVICIO_PUSH_NO_DISPONIBLE,
      );
    }
  }

  private async terminar(
    s: SolicitudMotorPersistida,
    estado: 'NO_ENVIADA' | 'CANCELADA' | 'EXPIRADA',
    causa: string,
  ): Promise<void> {
    const id = s.historial.idNotificacion;
    const envio = await this.motor.envio(id);
    if (envio?.estado === 'ENTREGADA') {
      await this.sincronizar.execute(envio);
      return;
    }
    if (envio)
      await this.motor.terminarEnvio(
        id,
        estado === 'EXPIRADA' ? 'EXPIRADA' : 'CANCELADA',
        causa,
      );
    const actual = await this.historial.buscarPorId(id);
    if (actual?.estadoEntrega === 'PENDIENTE')
      await this.actualizar.execute({ idNotificacion: id, estado, causa });
  }

  private revision(expira: Date): Date {
    return new Date(Math.min(Date.now() + REEVALUACION_MS, expira.getTime()));
  }

  private async obtenerVigencia(tipo: TipoMensaje): Promise<number> {
    const horas = await this.motor.vigenciaHoras(tipo).catch(() => null);
    if (horas !== null && Number.isInteger(horas) && horas > 0 && horas <= 24)
      return horas;
    this.logger.error({ codigo: 'VIGENCIA_INVALIDA', tipo });
    return 2;
  }

  private async obtenerParametros(): Promise<ParametrosNotificacion | null> {
    try {
      this.configuracion.registrar(await this.parametros.obtener());
    } catch {
      this.logger.warn(
        'Configuración de envío no disponible; se consulta la última válida.',
      );
    }
    return this.configuracion.obtener();
  }
}
