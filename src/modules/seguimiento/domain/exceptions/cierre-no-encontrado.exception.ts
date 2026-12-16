import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class CierreNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO';

  constructor() {
    super('Aún no has cerrado ninguna unidad.', 'CIERRE_NO_ENCONTRADO');
  }
}
