import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { RolesGuard } from '../../shared/presentation/guards/role-guard';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { AdministrativoModule } from '../administrativo/administrativo.module';
import { ChatApplicationProviders } from './application/chat.providers';
import { TrazabilidadPort } from './application/ports/trazabilidad-sesion.port';
import { EventosDiarioChatPort } from './application/ports/eventos-diario-chat.port';
import { ProgramacionSesionesChatPort } from './application/ports/programacion-sesiones-chat.port';
import { PrismaEventosDiarioChatAdapter } from './infrastructure/persistence/prisma-eventos-diario-chat.adapter';
import { ChatInfrastructureProviders } from './infrastructure/chat.providers';
import { ChatPresentationProviders } from './presentation/chat.providers';
import { ErrorConversacionalFilter } from './presentation/filters/error-conversacional.filter';
import { ConsultarPublicadoPersonalizadoUseCase } from './application/use-cases/arbol-personalizado/consultar-publicado-personalizado.use-case';
import { ChatLecturaModule } from './chat-lectura.module';

@Module({
  // AdministrativoModule aporta el guard de permisos individuales (RF-04).
  imports: [
    PrismaModule,
    UsuariosModule,
    CronogramaModule,
    AdministrativoModule,
    ChatLecturaModule,
  ],
  controllers: [...ChatPresentationProviders],
  providers: [
    ...ChatApplicationProviders,
    ...ChatInfrastructureProviders,
    RolesGuard,
    {
      provide: EventosDiarioChatPort,
      useClass: PrismaEventosDiarioChatAdapter,
    },
    ErrorConversacionalFilter,
  ],
  exports: [
    ConsultarPublicadoPersonalizadoUseCase,
    ChatLecturaModule,
    TrazabilidadPort,
    EventosDiarioChatPort,
    ProgramacionSesionesChatPort,
  ],
})
export class ChatModule {}
