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
import { NodemailerEmailService } from './email/nodemailer-email';
import { RecoveryTokenGenerator } from '../application/ports/passhwor-recovery-token-generator';
import { ExpirarCodigosCron } from './cron/expirar-codigos.cron';
import { RecoveryCodeHasher } from '../application/ports/recovery-code-hasher';
import { Sha256RecoveryCodeHasher } from './security/sha256-recovery-code-hasher';
import { PrismaConsentimientoRepository } from './persistence/prisma-consentimiento.repository';
import { ConsentimientosRepository } from '../domain/repositories/consetimientos.repository';

import { RegistroEstudiantePublisher } from '../application/ports/registro-estudiante.publisher';
import { NestRegistroEstudiantePublisher } from './messaging/nest-registro-estudiante.publisher';

export const UsuarioInfraestructureProviders = [
  { provide: LineaBaseConsumoPort, useClass: PrismaLineaBaseConsumoAdapter },
  {
    provide: CohorteParticipantePort,
    useClass: PrismaCohorteParticipanteAdapter,
  },
  {
    provide: RegistroEstudiantePublisher,
    useClass: NestRegistroEstudiantePublisher,
  },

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
    useClass: NodemailerEmailService,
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
];
