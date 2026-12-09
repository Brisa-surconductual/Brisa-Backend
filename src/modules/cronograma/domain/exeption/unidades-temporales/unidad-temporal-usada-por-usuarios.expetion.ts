import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class unidadTemporalUsadaPorUsuariosException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'No se puede actualizar la unidad temporal usada por usuarios ',
      'UNIDAD_TEMPORAL_USADA_POR_USUARIOS',
    );
  }
}
