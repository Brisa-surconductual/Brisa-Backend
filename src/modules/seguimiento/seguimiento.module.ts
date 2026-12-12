import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { ChatModule } from '../chat/chat.module';
import { ParametrosVigentesPort } from './application/ports/parametros-vigentes.port';
import { SeguimientoApplicationProviders } from './application/seguimiento.providers';
import { ActualizarParametroSeguimientoUseCase } from './application/use-cases/actualizar-parametro-seguimiento.use-case';
import { BarridoSesionesChatUseCase } from './application/use-cases/barrido-sesiones-chat.use-case';
import { ConsultarParametrosSeguimientoUseCase } from './application/use-cases/consultar-parametros-seguimiento.use-case';
import { SeguimientoInfrastructureProviders } from './infrastructure/seguimiento.providers';

@Module({
  imports: [PrismaModule, ChatModule],
  providers: [
    ...SeguimientoApplicationProviders,
    ...SeguimientoInfrastructureProviders,
  ],
  exports: [
    ParametrosVigentesPort,
    ConsultarParametrosSeguimientoUseCase,
    ActualizarParametroSeguimientoUseCase,
    BarridoSesionesChatUseCase,
  ],
})
export class SeguimientoModule {}
