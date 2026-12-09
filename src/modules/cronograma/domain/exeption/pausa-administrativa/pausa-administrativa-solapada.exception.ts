import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class PausaAdministrativaSolapadaException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'La pausa administrativa se solapa con una pausa previamente registrada para este usuario.',
      'PAUSA_ADMINISTRATIVA_SOLAPADA',
    );
  }
}
