import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../prisma/prisma.module';
import { ChatLecturaModule } from '../chat/chat-lectura.module';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { ParametrosVigentesPort } from './application/ports/parametros-vigentes.port';
import { VistaCohortePort } from './application/ports/vista-cohorte.port';
import { SenalesRachaPort } from './application/ports/senales-racha.port';
import { ConsultaSeguimientoParticipantesPort } from './application/ports/consulta-seguimiento-participantes.port';
import { SeguimientoApplicationProviders } from './application/seguimiento.providers';
import { ActualizarParametroSeguimientoUseCase } from './application/use-cases/actualizar-parametro-seguimiento.use-case';
import { BarridoSesionesChatUseCase } from './application/use-cases/barrido-sesiones-chat.use-case';
import { CalcularConsumoUseCase } from './application/use-cases/calcular-consumo.use-case';
import { ConsultarAdherenciaGlobalUseCase } from './application/use-cases/consultar-adherencia-global.use-case';
import { ConsultarParametrosSeguimientoUseCase } from './application/use-cases/consultar-parametros-seguimiento.use-case';
import { SeguimientoInfrastructureProviders } from './infrastructure/seguimiento.providers';
import { SeguimientoPresentationControllers } from './presentation/seguimiento.providers';

@Module({
  imports: [PrismaModule, CronogramaModule, UsuariosModule, ChatLecturaModule],
  controllers: [...SeguimientoPresentationControllers],
  providers: [
    ...SeguimientoApplicationProviders,
    ...SeguimientoInfrastructureProviders,
  ],
  exports: [
    ParametrosVigentesPort,
    VistaCohortePort,
    ConsultaSeguimientoParticipantesPort,
    SenalesRachaPort,
    ConsultarParametrosSeguimientoUseCase,
    ActualizarParametroSeguimientoUseCase,
    CalcularConsumoUseCase,
    ConsultarAdherenciaGlobalUseCase,
    BarridoSesionesChatUseCase,
  ],
})
export class SeguimientoModule {}
