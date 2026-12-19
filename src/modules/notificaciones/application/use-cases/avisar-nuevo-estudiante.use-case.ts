import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isISO8601, isUUID } from 'class-validator';
import type {
  EventoRegistroCompletado,
  RegistroCompletadoRecibido,
} from '../../../../shared/application/contracts/registro-completado';
import { HistorialDatosInvalidosException } from '../../domain/exceptions/historial-datos-invalidos.exception';
import { OrigenRegistroCompletadoNoAutorizadoException } from '../../domain/exceptions/origen-registro-completado-no-autorizado.exception';
import { RecepcionRegistroCompletadoRepository } from '../../domain/repositories/recepcion-registro-completado.repository';
import { RegistrarAvisoNuevoEstudianteUseCase } from './registrar-aviso-nuevo-estudiante.use-case';

/** Credencial interna utilizada exclusivamente por el adaptador de M01. */
export const ORIGEN_REGISTRO_COMPLETADO_M01 = Symbol('M01:REGISTRO_COMPLETADO');

@Injectable()
export class AvisarNuevoEstudianteUseCase {
  private readonly logger = new Logger(AvisarNuevoEstudianteUseCase.name);

  constructor(
    private readonly recepcion: RecepcionRegistroCompletadoRepository,
    private readonly registrar: RegistrarAvisoNuevoEstudianteUseCase,
  ) {}

  async execute(
    evento: EventoRegistroCompletado,
    origen?: unknown,
  ): Promise<RegistroCompletadoRecibido> {
    if (origen !== ORIGEN_REGISTRO_COMPLETADO_M01) {
      throw new OrigenRegistroCompletadoNoAutorizadoException();
    }
    if (
      !isUUID(evento?.id_evento_registro) ||
      !isUUID(evento?.id_usuario_estudiante) ||
      !isISO8601(evento?.fecha_registro_completo, { strict: true }) ||
      !/(?:Z|[+-]\d{2}:\d{2})$/.test(evento.fecha_registro_completo)
    ) {
      throw new HistorialDatosInvalidosException(
        'EVENTO_REGISTRO_COMPLETADO_INVALIDO',
      );
    }

    const idReserva = randomUUID();
    if (!(await this.recepcion.reservar(evento, idReserva))) {
      return { recibido: true };
    }
    try {
      await this.registrar.execute(evento.id_evento_registro);
      await this.recepcion.completar(evento.id_evento_registro, idReserva);
    } catch (error) {
      try {
        await this.recepcion.liberar(evento.id_evento_registro, idReserva);
      } catch {
        this.logger.warn(
          'No fue posible liberar la reserva del aviso de registro.',
        );
      }
      throw error;
    }
    return { recibido: true };
  }
}
