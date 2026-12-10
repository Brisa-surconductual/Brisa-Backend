import {
  ExcepcionDominio,
  type TipoErrorDominio,
} from '../../../../shared/domain/exceptions';

export class ReglaOperacionUsuarioException extends ExcepcionDominio {
  constructor(
    readonly tipo: TipoErrorDominio,
    mensaje: string,
    codigo: string,
    opciones?: ErrorOptions,
  ) {
    super(mensaje, codigo, undefined, opciones);
  }
}
