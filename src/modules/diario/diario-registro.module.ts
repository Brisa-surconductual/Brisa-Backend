import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { RolesGuard } from '../../shared/presentation/guards/role-guard';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { UsersModule } from '../usuarios/users.module';
import { ConsultarConfiguracionDiarioUseCase } from './application/use-cases/consultar-configuracion-diario.use-case';
import { ConsultarGuiasDiarioUseCase } from './application/use-cases/consultar-guias-diario.use-case';
import { ConsultarEstadosEmocionalesUseCase } from './application/use-cases/consultar-estados-emocionales.use-case';
import { RegistrarEntradaDiarioUseCase } from './application/use-cases/registrar-entrada-diario.use-case';
import { RegistroDiarioRepository } from './domain/repositories/registro-diario.repository';
import { PrismaRegistroDiarioRepository } from './infrastructure/persistence/prisma-registro-diario.repository';
import { RegistroDiarioController } from './presentation/controllers/registro-diario.controller';

@Module({
  imports: [PrismaModule, UsersModule, CronogramaModule],
  controllers: [RegistroDiarioController],
  providers: [
    RolesGuard,
    ConsultarConfiguracionDiarioUseCase,
    ConsultarEstadosEmocionalesUseCase,
    ConsultarGuiasDiarioUseCase,
    RegistrarEntradaDiarioUseCase,
    {
      provide: RegistroDiarioRepository,
      useClass: PrismaRegistroDiarioRepository,
    },
  ],
})
export class DiarioRegistroModule {}
