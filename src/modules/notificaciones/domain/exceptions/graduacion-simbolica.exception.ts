import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class GraduacionSimbolicaException extends ExcepcionDominio {
  constructor(
    readonly tipo:
      'PROHIBIDO' | 'NO_ENCONTRADO' | 'SOLICITUD_INVALIDA' | 'CONFLICTO',
    codigo: string,
    mensaje: string,
  ) {
    super(mensaje, codigo);
  }
}
