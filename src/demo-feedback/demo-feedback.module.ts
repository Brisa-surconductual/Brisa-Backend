import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { RegistrarFeedbackDemoUseCase } from './application/registrar-feedback-demo.use-case';
import { FeedbackDemoRepository } from './domain/feedback-demo.repository';
import { PrismaFeedbackDemoRepository } from './infrastructure/prisma-feedback-demo.repository';
import { DemoFeedbackController } from './presentation/demo-feedback.controller';

/**
 * Feedback de los demos (equipo de psicología). TEMPORAL y fuera del
 * monolito modular: no depende de ningún módulo de `modules/` ni ellos de él.
 * Para retirarlo: borrar esta carpeta, su línea en app.module.ts y la tabla.
 */
@Module({
  imports: [PrismaModule],
  controllers: [DemoFeedbackController],
  providers: [
    RegistrarFeedbackDemoUseCase,
    { provide: FeedbackDemoRepository, useClass: PrismaFeedbackDemoRepository },
  ],
})
export class DemoFeedbackModule {}
