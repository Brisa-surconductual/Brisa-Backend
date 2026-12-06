import { Injectable } from '@nestjs/common';
import type { FeedbackDemoRegistrado } from '../domain/feedback-demo.entity';
import { FeedbackDemoRepository } from '../domain/feedback-demo.repository';
import type { RegistrarFeedbackDemoDtoRequest } from './registrar-feedback-demo.dto-request';

@Injectable()
export class RegistrarFeedbackDemoUseCase {
  constructor(private readonly repositorio: FeedbackDemoRepository) {}

  execute(
    dto: RegistrarFeedbackDemoDtoRequest,
  ): Promise<FeedbackDemoRegistrado> {
    return this.repositorio.guardar({
      modulo: dto.modulo,
      ruta: dto.ruta,
      satisfaccion: dto.satisfaccion,
      accion: dto.accion || null,
      comentario: dto.comentario || null,
    });
  }
}
