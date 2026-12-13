import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { UsersModule } from '../usuarios/users.module';
import { ParametrosVigentesPort } from './application/ports/parametros-vigentes.port';
import { VistaCohortePort } from './application/ports/vista-cohorte.port';
import { ConsultaSeguimientoParticipantesPort } from './application/ports/consulta-seguimiento-participantes.port';
import { SeguimientoApplicationProviders } from './application/seguimiento.providers';
import { ActualizarParametroSeguimientoUseCase } from './application/use-cases/actualizar-parametro-seguimiento.use-case';
import { CalcularConsumoUseCase } from './application/use-cases/calcular-consumo.use-case';
import { ConsultarAdherenciaGlobalUseCase } from './application/use-cases/consultar-adherencia-global.use-case';
import { ConsultarParametrosSeguimientoUseCase } from './application/use-cases/consultar-parametros-seguimiento.use-case';
import { SeguimientoInfrastructureProviders } from './infrastructure/seguimiento.providers';
import { SeguimientoPresentationControllers } from './presentation/seguimiento.providers';

@Module({
  imports: [PrismaModule, CronogramaModule, UsersModule],
  controllers: [...SeguimientoPresentationControllers],
  providers: [
    ...SeguimientoApplicationProviders,
    ...SeguimientoInfrastructureProviders,
  ],
  exports: [
    ParametrosVigentesPort,
    VistaCohortePort,
    ConsultaSeguimientoParticipantesPort,
    ConsultarParametrosSeguimientoUseCase,
    ActualizarParametroSeguimientoUseCase,
    CalcularConsumoUseCase,
    ConsultarAdherenciaGlobalUseCase,
  ],
})
export class SeguimientoModule {}
