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
import { CaptchaNoDisponibleAdapter } from './security/captcha-no-disponible.adapter';
import { LimpiarIntentosAutenticacionCron } from './cron/limpiar-intentos-autenticacion.cron';

export const SesionInfrastructureProviders = [
  {
    provide: IntentosAutenticacionRepository,
    useClass: PrismaIntentosAutenticacionRepository,
  },
  {
    provide: PoliticaIntentosAutenticacion,
    useFactory: crearPoliticaIntentosAutenticacion,
  },
  { provide: CaptchaPort, useClass: CaptchaNoDisponibleAdapter },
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
];
