import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class unidadTemporalUtilizadaPorUsuariosException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'No se puede eliminar la unidad temporal porque ya ha sido utilizada por usuarios',
      'UNIDAD_TEMPORAL_UTILIZADA_POR_USUARIOS',
    );
  }
}
