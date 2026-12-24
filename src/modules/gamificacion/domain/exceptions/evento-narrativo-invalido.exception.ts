import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import type { TipoErrorDominio } from '../../../../shared/domain/exceptions/tipo-error-dominio';

/** Mensajes de los flujos alternos del RF-119. */
const ERRORES = {
  TIPO_EVENTO_NO_PERMITIDO: [
    'NO_PROCESABLE',
    'El tipo de evento desencadenante proporcionado no es válido o no está permitido para el registro de auditoría narrativa.',
  ],
  EVENTO_INCOMPLETO: [
    'SOLICITUD_INVALIDA',
    'La solicitud de registro de auditoría carece de campos obligatorios para garantizar la trazabilidad del evento.',
  ],
  ESTADO_NO_PERMITIDO: [
    'NO_PROCESABLE',
    'El estado del evento solo admite identificadores, códigos y números de la historia.',
  ],
} as const satisfies Record<string, readonly [TipoErrorDominio, string]>;

export class EventoNarrativoInvalidoException extends ExcepcionDominio {
  readonly tipo: TipoErrorDominio;

  constructor(codigo: keyof typeof ERRORES) {
    super(ERRORES[codigo][1], codigo);
    this.tipo = ERRORES[codigo][0];
  }
}
