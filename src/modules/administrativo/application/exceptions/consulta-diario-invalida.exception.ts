import { BadRequestException } from '@nestjs/common';

/**
 * RF-48: paginación, filtros o código de participante no válidos en
 * `GET /admin/participantes/:codigo_participante/diario`. El mensaje es fijo y
 * nunca repite lo que envió el usuario.
 */
export class ConsultaDiarioInvalidaException extends BadRequestException {
  constructor() {
    super({
      status: 400,
      codigo: 'PARAMETRO_INVALIDO',
      mensaje: 'Los parámetros de la consulta del diario no son válidos.',
    });
  }
}
