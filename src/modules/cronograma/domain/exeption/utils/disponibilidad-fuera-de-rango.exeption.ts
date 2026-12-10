import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

export class DisponibilidadFueraDeRangoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'La disponibilidad del contenido debe estar dentro del rango de la unidad temporal asignada.',
      'DISPONIBILIDAD_FUERA_DE_RANGO',
    );
  }
}
