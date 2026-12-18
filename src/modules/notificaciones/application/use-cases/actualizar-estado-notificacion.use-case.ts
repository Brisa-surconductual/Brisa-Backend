import { Injectable } from '@nestjs/common';
import type { EstadoEntrega } from '../../domain/enums/estado-entrega.enum';
import {
  validarCausa,
  validarTransicion,
} from '../../domain/policies/historial-notificacion.policy';
import { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';
import { TransicionEstadoNotificacionInvalidaException } from '../../domain/exceptions/transicion-estado-notificacion-invalida.exception';
import { NotificacionNoEncontradaException } from '../exceptions/notificacion-no-encontrada.exception';

export interface ActualizarEstadoNotificacion {
  idNotificacion: string;
  estado: EstadoEntrega;
  causa?: string | null;
  entregadoEn?: Date;
}

/** Aplica un cambio de estado válido; lo invocan los módulos de envío. */
@Injectable()
export class ActualizarEstadoNotificacionUseCase {
  constructor(private readonly historial: HistorialNotificacionesRepository) {}

  async execute(cambio: ActualizarEstadoNotificacion): Promise<void> {
    const actual = await this.historial.buscarPorId(cambio.idNotificacion);
    if (!actual) throw new NotificacionNoEncontradaException();

    // Idempotente: repetir el cambio ya aplicado no es un error.
    if (actual.estadoEntrega === cambio.estado) return;

    validarTransicion(actual.estadoEntrega, cambio.estado);
    const causa = cambio.causa ?? null;
    validarCausa(cambio.estado, causa);

    const guardado = await this.historial.guardarEstado({
      idNotificacion: cambio.idNotificacion,
      estadoEsperado: actual.estadoEntrega,
      estado: cambio.estado,
      causa,
      entregadoEn:
        cambio.estado === 'ENTREGADA'
          ? (cambio.entregadoEn ?? new Date())
          : null,
    });
    if (guardado) return;

    // Otro proceso cambió el estado entre la lectura y el guardado.
    const vigente = await this.historial.buscarPorId(cambio.idNotificacion);
    if (vigente?.estadoEntrega === cambio.estado) return;
    throw new TransicionEstadoNotificacionInvalidaException(
      actual.estadoEntrega,
      cambio.estado,
    );
  }
}
