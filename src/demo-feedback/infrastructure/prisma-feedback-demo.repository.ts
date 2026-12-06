import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  FeedbackDemo,
  FeedbackDemoRegistrado,
} from '../domain/feedback-demo.entity';
import { FeedbackDemoRepository } from '../domain/feedback-demo.repository';

/**
 * SQL directo: `demo.feedback_demo` queda fuera de schema.prisma a propósito
 * (no es parte del producto), así que no hay modelo de Prisma para ella.
 */
@Injectable()
export class PrismaFeedbackDemoRepository extends FeedbackDemoRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async guardar(f: FeedbackDemo): Promise<FeedbackDemoRegistrado> {
    const [fila] = await this.prisma.$queryRaw<FeedbackDemoRegistrado[]>`
      INSERT INTO demo.feedback_demo
        (modulo, ruta, satisfaccion, accion, comentario)
      VALUES
        (${f.modulo}, ${f.ruta}, ${f.satisfaccion}, ${f.accion}, ${f.comentario})
      RETURNING id_feedback, fecha_creacion`;
    return fila;
  }
}
