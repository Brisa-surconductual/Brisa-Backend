import { IsBoolean, IsDefined } from 'class-validator';
import { UnidadTemporal } from '../../../domain/entities/unidad-temporal.entity';

export class ActualizarHistoriaUnidadDtoRequest {
  @IsDefined()
  @IsBoolean()
  tiene_historia!: boolean;
}

export class HistoriaUnidadDtoResponse {
  id_unidad_temporal!: string;
  nombre_unidad!: string;
  tiene_historia!: boolean;

  static desde(unidad: UnidadTemporal): HistoriaUnidadDtoResponse {
    return {
      id_unidad_temporal: unidad.id_unidad_Temporal,
      nombre_unidad: String(unidad.nombre),
      tiene_historia: unidad.tiene_historia,
    };
  }
}
