import { IniciarSesionUseCase } from './use-cases/iniciar-sesion.use-case';
import { CerrarSesionUseCase } from './use-cases/cerrar-sesion.use-case';
import { RegistrarActividadSesionUseCase } from './use-cases/registrar-actividad-sesion.use-case';
import { ExpirarSesionesUseCase } from './use-cases/expirar-sesiones.use-case';
import { RenovarCsrfSesionUseCase } from './use-cases/renovar-csrf-sesion.use-case';
import { EstadoRegistroSesionService } from './services/estado-registro-sesion.service';
import {ActualizarConsentimientoUseCase} from './use-cases/actualizar-consentimeinto.use-case'

export const SesionApplicationProviders = [
  EstadoRegistroSesionService,
  IniciarSesionUseCase,
  CerrarSesionUseCase,
  RegistrarActividadSesionUseCase,
  ExpirarSesionesUseCase,
  RenovarCsrfSesionUseCase,
  ActualizarConsentimientoUseCase
];
