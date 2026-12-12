import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { ChatModule } from '../chat/chat.module';
import { SeguimientoApplicationProviders } from './application/seguimiento.providers';
import { BarridoSesionesChatUseCase } from './application/use-cases/barrido-sesiones-chat.use-case';
import { SeguimientoInfrastructureProviders } from './infrastructure/seguimiento.providers';

@Module({
  imports: [PrismaModule, ChatModule],
  providers: [
    ...SeguimientoApplicationProviders,
    ...SeguimientoInfrastructureProviders,
  ],
  exports: [BarridoSesionesChatUseCase],
})
export class SeguimientoModule {}
