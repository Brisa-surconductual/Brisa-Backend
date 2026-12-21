import { UnidadTemporal } from '../../../domain/entities/unidad-temporal.entity';
import { HistoriaUnidadDtoResponse } from '../unidadTemporal/actualizar-historia-unidad.dto';

export class UnidadTemporalDtoResponse extends HistoriaUnidadDtoResponse {
  mensaje!: string;

  static crear(unidad: UnidadTemporal): UnidadTemporalDtoResponse {
    return {
      ...HistoriaUnidadDtoResponse.desde(unidad),
      mensaje: 'Unidad temporal creada correctamente.',
    };
  }
}
