import { CreacionUsuarioUseCase } from './use-cases/creacion-usuario.use-case';
import { RecuperacionUseCase } from './use-cases/recuperacion-contrasena.use-case';
import { ActualizarContrasenaUseCase } from './use-cases/actualizar-contraseña.use-case';
import { ExpirarCodigosUseCase } from './use-cases/expirar-codigos.use-case';
import { CreacionAdministradorUseCase } from './use-cases/creacion-adimistrador.use-case';
import { SessionService } from './services/sesion.service';
import { BuscarUsuariosUseCase } from './use-cases/buscar-usuario.use-case';
import { ObtenerContenidoVigenteUseCase } from './use-cases/obtener-contenido-vigente.use-case';
import { IniciarSesionUseCase } from './use-cases/iniciar-sesion.use-case';
import { CerrarSesionUseCase } from './use-cases/cerrar-sesion.use-case';
import { RegistrarActividadSesionUseCase } from './use-cases/registrar-actividad-sesion.use-case';
import { ExpirarSesionesUseCase } from './use-cases/expirar-sesiones.use-case';
import { RenovarCsrfSesionUseCase } from './use-cases/renovar-csrf-sesion.use-case';
import { EstadoRegistroSesionService } from './services/estado-registro-sesion.service';
import { ActualizarConsentimientoUseCase } from './use-cases/actualizar-consentimeinto.use-case';

export const SesionApplicationProviders = [
  EstadoRegistroSesionService,
  IniciarSesionUseCase,
  CerrarSesionUseCase,
  RegistrarActividadSesionUseCase,
  ExpirarSesionesUseCase,
  RenovarCsrfSesionUseCase,
  ActualizarConsentimientoUseCase,
];
import { ConsultarEstadisticasProgramaUseCase } from './use-cases/consultar-estadisticas-programa.use-case';

import { VerificacionCaptchaService } from './services/verificacion-captcha.service';
import { VerificarRegistroUseCase } from './use-cases/verificar-registro.use-case';

export const UsuariosApplicationProviders = [
  VerificacionCaptchaService,
  VerificarRegistroUseCase,
  CreacionUsuarioUseCase,
  RecuperacionUseCase,
  ActualizarContrasenaUseCase,
  ExpirarCodigosUseCase,
  CreacionAdministradorUseCase,
  SessionService,
  BuscarUsuariosUseCase,
  ObtenerContenidoVigenteUseCase,
  EstadoRegistroSesionService,
  IniciarSesionUseCase,
  CerrarSesionUseCase,
  RegistrarActividadSesionUseCase,
  ExpirarSesionesUseCase,
  RenovarCsrfSesionUseCase,
  ActualizarConsentimientoUseCase,
  ConsultarEstadisticasProgramaUseCase,
];
