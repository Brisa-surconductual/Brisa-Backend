import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class ModuloDestinoNoDisponibleException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super(
      'Uno o más módulos destino no existen o están inactivos.',
      'MODULO_DESTINO_NO_DISPONIBLE',
    );
  }
}
