import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

/**
 * RF-48: paginación, filtros o código de participante no válidos en
 * `GET /admin/participantes/:codigo_participante/diario`. El mensaje es fijo y
 * nunca repite lo que envió el usuario.
 */
export class ConsultaDiarioInvalidaException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA' as const;

  constructor() {
    super(
      'Los parámetros de la consulta del diario no son válidos.',
      'PARAMETRO_INVALIDO',
    );
  }
}
