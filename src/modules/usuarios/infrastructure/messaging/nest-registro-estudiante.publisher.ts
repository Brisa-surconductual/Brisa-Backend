import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  ESTUDIANTE_REGISTRADO,
  type EstudianteRegistradoPayload,
  RegistroEstudiantePublisher,
} from '../../application/ports/registro-estudiante.publisher';

@Injectable()
export class NestRegistroEstudiantePublisher extends RegistroEstudiantePublisher {
  constructor(private readonly eventos: EventEmitter2) {
    super();
  }

  async publicar(idUsuario: string): Promise<void> {
    // `idEvento` identifica este registro sin revelar al estudiante (RF-95).
    const payload: EstudianteRegistradoPayload = {
      idUsuario,
      idEvento: randomUUID(),
    };
    await this.eventos.emitAsync(ESTUDIANTE_REGISTRADO, payload);
  }
}
