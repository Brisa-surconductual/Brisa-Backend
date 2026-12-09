import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class PausaAdministrativaNoEncontradaException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO' as const;

  constructor() {
    super(
      'La pausa administrativa no fue encontrada para el usuario indicado.',
      'PAUSA_ADMINISTRATIVA_NO_ENCONTRADA',
    );
  }
}
