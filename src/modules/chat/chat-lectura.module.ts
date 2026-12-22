import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { ActividadChatPort } from './application/ports/actividad-chat.port';
import { PerfilClinicoVigentePort } from './application/ports/perfil-clinico-vigente.port';
import { VariablesEtiquetadasPort } from './application/ports/variables-etiquetadas.port';
import { VariablesEtiquetadasService } from './application/services/variables-etiquetadas.service';
import { VariablesEtiquetadasRepository } from './domain/repositories/variables-etiquetadas.repository';
import { PrismaPerfilClinicoVigenteAdapter } from './infrastructure/persistence/prisma-perfil-clinico-vigente.adapter';
import { PrismaActividadChatAdapter } from './infrastructure/persistence/prisma-actividad-chat.adapter';
import { PrismaVariablesEtiquetadasRepository } from './infrastructure/persistence/prisma-variables-etiquetadas.repository';
import { SosLecturaModule } from './sos-lectura.module';

/*
 * Lecturas del chat para otros módulos. Vive aparte de ChatModule porque este
 * importa AdministrativoModule, que a su vez importa SeguimientoModule.
 */
@Module({
  imports: [PrismaModule, CronogramaModule, SosLecturaModule],
  providers: [
    { provide: ActividadChatPort, useClass: PrismaActividadChatAdapter },
    {
      provide: VariablesEtiquetadasPort,
      useClass: VariablesEtiquetadasService,
    },
    {
      provide: VariablesEtiquetadasRepository,
      useClass: PrismaVariablesEtiquetadasRepository,
    },
    {
      provide: PerfilClinicoVigentePort,
      useClass: PrismaPerfilClinicoVigenteAdapter,
    },
  ],
  exports: [
    SosLecturaModule,
    ActividadChatPort,
    VariablesEtiquetadasPort,
    VariablesEtiquetadasRepository,
    PerfilClinicoVigentePort,
  ],
})
export class ChatLecturaModule {}
