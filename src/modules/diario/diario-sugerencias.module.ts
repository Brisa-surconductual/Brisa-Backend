import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { CronogramaModule } from '../cronograma/cronograma.module';
import { UsersModule } from '../usuarios/users.module';
import { EvaluarSugerenciasDiarioUseCase } from './application/use-cases/evaluar-sugerencias-diario.use-case';
import { ResponderSugerenciaDiarioUseCase } from './application/use-cases/responder-sugerencia-diario.use-case';
import { SugerenciasDiarioRepository } from './domain/repositories/sugerencias-diario.repository';
import { PrismaSugerenciasDiarioRepository } from './infrastructure/persistence/prisma-sugerencias-diario.repository';
import { SugerenciasDiarioController } from './presentation/controllers/sugerencias-diario.controller';

@Module({
  imports: [UsersModule, ChatModule, CronogramaModule],
  controllers: [SugerenciasDiarioController],
  providers: [
    EvaluarSugerenciasDiarioUseCase,
    ResponderSugerenciaDiarioUseCase,
    {
      provide: SugerenciasDiarioRepository,
      useClass: PrismaSugerenciasDiarioRepository,
    },
  ],
})
export class DiarioSugerenciasModule {}
