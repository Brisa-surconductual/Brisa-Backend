import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ESTUDIANTE_REGISTRADO,
  type EstudianteRegistradoPayload,
} from '../../../usuarios/application/ports/registro-estudiante.publisher';
import { RegistrarAvisoNuevoEstudianteUseCase } from '../../application/use-cases/registrar-aviso-nuevo-estudiante.use-case';

@Injectable()
export class AvisoNuevoEstudianteListener {
  private readonly logger = new Logger(AvisoNuevoEstudianteListener.name);

  constructor(private readonly aviso: RegistrarAvisoNuevoEstudianteUseCase) {}

  /** Solo usa `idEvento`: el id del estudiante no pasa al historial del equipo. */
  @OnEvent(ESTUDIANTE_REGISTRADO)
  async ejecutar({
    idEvento,
  }: Partial<EstudianteRegistradoPayload>): Promise<void> {
    if (!idEvento) {
      this.logger.warn(
        'El evento de registro llegó sin idEvento: no se registró el aviso.',
      );
      return;
    }
    try {
      await this.aviso.execute(idEvento);
    } catch (error: unknown) {
      // El registro ya está confirmado: no se bloquea por el aviso al equipo.
      this.logger.warn(
        `El aviso de nuevo estudiante quedó sin registrar: ${error instanceof Error ? error.message : 'error desconocido'}`,
      );
    }
  }
}
