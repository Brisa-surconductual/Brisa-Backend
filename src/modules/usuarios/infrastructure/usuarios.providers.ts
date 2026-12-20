import { CohorteParticipantePort } from '../../../shared/application/ports/cohorte-participante.port';
import { PrismaCohorteParticipanteAdapter } from '../../../shared/infrastructure/persistence/prisma-cohorte-participante.adapter';
import { UsuarioRepository } from '../domain/repositories/user.repository';
import { LineaBaseConsumoPort } from '../application/ports/linea-base-consumo.port';
import { PrismaLineaBaseConsumoAdapter } from './persistence/prisma-linea-base-consumo.adapter';
import { PrismaUsuarioRepository } from './persistence/prisma-usuario.repository';
import { PasswordHasher } from '../application/ports/password-hasher';
import { BcryptPasswordHasher } from './security/bycrptPassword';
import { PrismaSolicitudRecuperacionRepository } from './persistence/prisma-solicitud-recuperacion.repository';
import { RecuperacionRepository } from '../domain/repositories/recuperacion.repository';
import { EmailService } from '../application/ports/email';
import { crearEmailService } from './email/email-provider.factory';
import { RecoveryTokenGenerator } from '../application/ports/passhwor-recovery-token-generator';
import { ExpirarCodigosCron } from './cron/expirar-codigos.cron';
import { RecoveryCodeHasher } from '../application/ports/recovery-code-hasher';
import { Sha256RecoveryCodeHasher } from './security/sha256-recovery-code-hasher';
import { PrismaConsentimientoRepository } from './persistence/prisma-consentimiento.repository';
import { ConsentimientosRepository } from '../domain/repositories/consetimientos.repository';
import { RegistroEstudiantePublisher } from '../application/ports/registro-estudiante.publisher';
import { NestRegistroEstudiantePublisher } from './messaging/nest-registro-estudiante.publisher';
import { RegistroCompletadoPort } from '../application/ports/registro-completado.port';
import { M07RegistroCompletadoAdapter } from './notificaciones/m07-registro-completado.adapter';
import { SesionRepository } from '../domain/repositories/sesion.repository';
import { SessionConfig } from '../application/ports/session-config';
import { SessionCookieConfig } from '../application/ports/session-cookie-config';
import { SessionTokenGenerator } from '../application/ports/session-token-generator';
import { SessionTokenHasher } from '../application/ports/session-token-hasher';
import { PrismaSesionRepository } from './persistence/prisma-sesion.repository';
import { EnvironmentSessionConfig } from './config/environment-session.config';
import { ExpirarSesionesCron } from './cron/expirar-sesiones.cron';
import { CryptoSessionTokenGenerator } from './security/crypto-session-token-generator';
import { Sha256SessionTokenHasher } from './security/sha256-session-token-hasher';
import { IntentosAutenticacionRepository } from '../domain/repositories/intentos-autenticacion.repository';
import { PrismaIntentosAutenticacionRepository } from './persistence/prisma-intentos-autenticacion.repository';
import { PoliticaIntentosAutenticacion } from '../domain/policies/intentos-autenticacion.policy';
import { crearPoliticaIntentosAutenticacion } from './config/environment-intentos-autenticacion.config';
import { CaptchaPort } from '../application/ports/captcha.port';
import { TurnstileAdapter } from './validation/turnstile.adapter';
import { ConfiguracionCaptcha } from '../application/ports/configuracion-captcha';
import { EnvironmentCaptchaConfig } from './config/environment-captcha.config';
import { PaseRegistroPort } from '../application/ports/pase-registro.port';
import { HmacPaseRegistro } from './security/hmac-pase-registro';
import { LimpiarIntentosAutenticacionCron } from './cron/limpiar-intentos-autenticacion.cron';
import { EstadisticasProgramaRepository } from '../domain/repositories/estadisticas-programa.repository';
import { PrismaEstadisticasProgramaRepository } from './persistence/prisma-estadisticas-programa.repository';

export const UsuariosInfrastructureProviders = [
  { provide: LineaBaseConsumoPort, useClass: PrismaLineaBaseConsumoAdapter },
  {
    provide: CohorteParticipantePort,
    useClass: PrismaCohorteParticipanteAdapter,
  },
  {
    provide: RegistroEstudiantePublisher,
    useClass: NestRegistroEstudiantePublisher,
  },

  { provide: RegistroCompletadoPort, useClass: M07RegistroCompletadoAdapter },

  {
    provide: UsuarioRepository,
    useClass: PrismaUsuarioRepository,
  },

  {
    provide: PasswordHasher,
    useClass: BcryptPasswordHasher,
  },

  {
    provide: RecoveryTokenGenerator,
    useClass: BcryptPasswordHasher,
  },

  {
    provide: RecuperacionRepository,
    useClass: PrismaSolicitudRecuperacionRepository,
  },

  {
    provide: EmailService,
    useFactory: crearEmailService,
  },

  {
    provide: RecoveryCodeHasher,
    useClass: Sha256RecoveryCodeHasher,
  },

  {
    provide: ConsentimientosRepository,
    useClass: PrismaConsentimientoRepository,
  },

  ExpirarCodigosCron,
  {
    provide: IntentosAutenticacionRepository,
    useClass: PrismaIntentosAutenticacionRepository,
  },
  {
    provide: PoliticaIntentosAutenticacion,
    useFactory: crearPoliticaIntentosAutenticacion,
  },
  {
    provide: EnvironmentCaptchaConfig,
    useFactory: () => new EnvironmentCaptchaConfig(),
  },
  { provide: ConfiguracionCaptcha, useExisting: EnvironmentCaptchaConfig },
  {
    provide: CaptchaPort,
    useFactory: (config: EnvironmentCaptchaConfig) =>
      new TurnstileAdapter(config.secretoTurnstile),
    inject: [EnvironmentCaptchaConfig],
  },
  {
    provide: PaseRegistroPort,
    useFactory: (config: EnvironmentCaptchaConfig) =>
      new HmacPaseRegistro(config.secretoPase),
    inject: [EnvironmentCaptchaConfig],
  },
  LimpiarIntentosAutenticacionCron,
  {
    provide: SesionRepository,
    useClass: PrismaSesionRepository,
  },
  EnvironmentSessionConfig,
  {
    provide: SessionConfig,
    useExisting: EnvironmentSessionConfig,
  },
  {
    provide: SessionCookieConfig,
    useExisting: EnvironmentSessionConfig,
  },
  {
    provide: SessionTokenGenerator,
    useClass: CryptoSessionTokenGenerator,
  },
  {
    provide: SessionTokenHasher,
    useClass: Sha256SessionTokenHasher,
  },
  ExpirarSesionesCron,
  {
    provide: EstadisticasProgramaRepository,
    useClass: PrismaEstadisticasProgramaRepository,
  },
];
