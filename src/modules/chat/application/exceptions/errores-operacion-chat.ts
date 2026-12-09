import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

export class ReglaOperacionChatException extends ExcepcionDominio {
  constructor(
    readonly tipo: TipoErrorDominio,
    mensaje: string,
    codigo: string,
    opciones?: ErrorOptions,
  ) {
    super(mensaje, codigo, undefined, opciones);
  }
}

export class ReglaConversacionalException extends ExcepcionDominio {
  constructor(
    readonly tipo: TipoErrorDominio,
    mensaje: string,
    codigo: string,
    opciones?: ErrorOptions,
  ) {
    super(mensaje, codigo, undefined, opciones);
  }
}
