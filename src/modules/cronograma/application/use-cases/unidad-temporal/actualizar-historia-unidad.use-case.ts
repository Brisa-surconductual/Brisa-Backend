import { Injectable } from '@nestjs/common';
import { UnidadTemporalRepository } from '../../../domain/repositories/unidad-temporal.repository';
import { ActualizarHistoriaUnidadDtoRequest, HistoriaUnidadDtoResponse } from '../../dto/unidadTemporal/actualizar-historia-unidad.dto';

@Injectable()
export class ActualizarHistoriaUnidadUseCase {
  constructor(private readonly unidades: UnidadTemporalRepository) {}

  async execute(idUnidad: string, dto: ActualizarHistoriaUnidadDtoRequest): Promise<HistoriaUnidadDtoResponse> {
    const unidad = await this.unidades.actualizarHistoria(idUnidad, dto.tiene_historia);
    return HistoriaUnidadDtoResponse.desde(unidad);
  }
}
