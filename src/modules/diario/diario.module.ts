import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { RolesGuard } from '../../shared/presentation/guards/role-guard';
import { ChatModule } from '../chat/chat.module';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { DiarioApplicationProviders } from './application/diario.providers';
import { DatosDiarioSeguimientoPort } from './application/ports/datos-diario-seguimiento.port';
import { MetricasActividadDiarioPort } from './application/ports/metricas-actividad-diario.port';
import { DiarioInfrastructureProviders } from './infrastructure/diario.providers';
import { DiarioPresentationProviders } from './presentation/diario.providers';

@Module({
  imports: [PrismaModule, UsuariosModule, CronogramaModule, ChatModule],
  controllers: [...DiarioPresentationProviders],
  providers: [
    RolesGuard,
    ...DiarioApplicationProviders,
    ...DiarioInfrastructureProviders,
  ],
  // M-05 (Seguimiento) consume el diario solo a través de estos puertos.
  exports: [MetricasActividadDiarioPort, DatosDiarioSeguimientoPort],
})
export class DiarioModule {}
