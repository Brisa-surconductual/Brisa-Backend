import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class SolapamientoConLimiteException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor(mensaje: string) {
    super(mensaje, 'SOLAPAMIENTO_CON_LIMITE');
  }
}
