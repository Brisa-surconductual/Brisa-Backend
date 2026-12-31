import { ConfiguracionPush } from './ports/configuracion-push';
import { EnviarNotificacionPushUseCase } from './use-cases/enviar-notificacion-push.use-case';
import {
  EliminarSuscripcionPushUseCase,
  RegistrarSuscripcionPushUseCase,
  VerificarSuscripcionPushUseCase,
} from './use-cases/gestionar-suscripciones-push.use-case';
import { ProcesarEnviosPendientesUseCase } from './use-cases/procesar-envios-pendientes.use-case';
import { ActualizarEstadoNotificacionUseCase } from './use-cases/actualizar-estado-notificacion.use-case';
import { ActualizarPreferenciaNotificacionesUseCase } from './use-cases/actualizar-preferencia-notificaciones.use-case';
import { ConsultarPreferenciaNotificacionesUseCase } from './use-cases/consultar-preferencia-notificaciones.use-case';
import { ConsultarHistorialPropioUseCase } from './use-cases/consultar-historial-propio.use-case';
import { MarcarNotificacionLeidaUseCase } from './use-cases/marcar-notificacion-leida.use-case';
import { DespacharAvisoNuevoEstudianteUseCase } from './use-cases/despachar-aviso-nuevo-estudiante.use-case';
import { SincronizarHistorialEnvioUseCase } from './use-cases/sincronizar-historial-envio.use-case';
import { ConciliarAvisosNuevoEstudianteUseCase } from './use-cases/conciliar-avisos-nuevo-estudiante.use-case';
import { RegistrarNotificacionHistorialUseCase } from './use-cases/registrar-notificacion-historial.use-case';
import { OptOutNotificacionesRepository } from '../domain/repositories/opt-out-notificaciones.repository';
import { PreferenciaNotificacionesRepository } from '../domain/repositories/preferencia-notificaciones.repository';
import { AvisarNuevoEstudianteUseCase } from './use-cases/avisar-nuevo-estudiante.use-case';
import { SeleccionarMensajeUseCase } from './use-cases/seleccionar-mensaje.use-case';
import { MotorEnvioNotificacionUseCase } from './use-cases/motor-envio-notificacion.use-case';
import { SilenciarPorGraduacionUseCase } from './use-cases/silenciar-por-graduacion.use-case';
import { ExcluirSilenciadosUseCase } from './use-cases/excluir-silenciados.use-case';
import { ConsultarMetricasNotificacionesUseCase } from './use-cases/consultar-metricas-notificaciones.use-case';
import { BloqueoSosService } from './services/bloqueo-sos.service';
import { UltimaConfiguracionValidaService } from './services/ultima-configuracion-valida.service';

export const NotificacionesApplicationProviders = [
  ConfiguracionPush,
  RegistrarSuscripcionPushUseCase,
  EliminarSuscripcionPushUseCase,
  VerificarSuscripcionPushUseCase,
  EnviarNotificacionPushUseCase,
  ProcesarEnviosPendientesUseCase,
  RegistrarNotificacionHistorialUseCase,
  ActualizarEstadoNotificacionUseCase,
  MarcarNotificacionLeidaUseCase,
  ConsultarHistorialPropioUseCase,
  ConsultarPreferenciaNotificacionesUseCase,
  ActualizarPreferenciaNotificacionesUseCase,
  SincronizarHistorialEnvioUseCase,
  ConciliarAvisosNuevoEstudianteUseCase,
  DespacharAvisoNuevoEstudianteUseCase,
  AvisarNuevoEstudianteUseCase,
  SeleccionarMensajeUseCase,
  MotorEnvioNotificacionUseCase,
  BloqueoSosService,
  UltimaConfiguracionValidaService,
  SilenciarPorGraduacionUseCase,
  ExcluirSilenciadosUseCase,
  ConsultarMetricasNotificacionesUseCase,
  {
    provide: OptOutNotificacionesRepository,
    useExisting: PreferenciaNotificacionesRepository,
  },
];
