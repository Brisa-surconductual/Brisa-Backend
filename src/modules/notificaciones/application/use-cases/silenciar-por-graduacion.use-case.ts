import { Injectable } from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import type {
  EventoGraduacionSimbolica,
  GraduacionSilenciada,
} from '../../../../shared/application/contracts/graduacion-simbolica';
import { GraduacionSimbolicaException } from '../../domain/exceptions/graduacion-simbolica.exception';
import { SilencioNotificacionesRepository } from '../../domain/repositories/silencio-notificaciones.repository';

/** Credencial interna del adaptador de M06, sin exposición HTTP. */
export const ORIGEN_GRADUACION_M06 = Symbol('M06:GRADUACION_SIMBOLICA');

@Injectable()
export class SilenciarPorGraduacionUseCase {
  constructor(private readonly silencio: SilencioNotificacionesRepository) {}

  async execute(
    evento: EventoGraduacionSimbolica,
    origen?: unknown,
  ): Promise<GraduacionSilenciada> {
    if (origen !== ORIGEN_GRADUACION_M06) {
      throw new GraduacionSimbolicaException(
        'PROHIBIDO',
        'ORIGEN_GRADUACION_NO_AUTORIZADO',
        'Origen del evento de graduación no autorizado.',
      );
    }
    if (
      !isUUID(evento?.id_usuario) ||
      !isUUID(evento?.id_evento_graduacion) ||
      !isISO8601(evento?.fecha_graduacion, { strict: true }) ||
      !/(?:Z|[+-]\d{2}:\d{2})$/.test(evento.fecha_graduacion) ||
      new Date(evento.fecha_graduacion) > new Date()
    ) {
      throw new GraduacionSimbolicaException(
        'SOLICITUD_INVALIDA',
        'EVENTO_GRADUACION_INVALIDO',
        'El evento de graduación es inválido.',
      );
    }
    const marca = await this.silencio.marcar(evento);
    if (marca === 'NO_ENCONTRADO') {
      throw new GraduacionSimbolicaException(
        'NO_ENCONTRADO',
        'USUARIO_NO_ENCONTRADO',
        'Usuario no encontrado.',
      );
    }
    if (marca === 'NO_ESTUDIANTE') {
      throw new GraduacionSimbolicaException(
        'SOLICITUD_INVALIDA',
        'DESTINATARIO_GRADUACION_INVALIDO',
        'El destinatario debe ser estudiante.',
      );
    }
    if (marca === 'EVENTO_AJENO') {
      throw new GraduacionSimbolicaException(
        'CONFLICTO',
        'EVENTO_GRADUACION_AJENO',
        'El evento pertenece a otro usuario.',
      );
    }
    return {
      silenciado: true,
      canceladas: await this.silencio.cancelarPendientes(evento.id_usuario),
    };
  }
}
