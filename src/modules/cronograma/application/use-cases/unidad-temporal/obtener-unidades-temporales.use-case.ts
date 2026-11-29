import { Injectable } from '@nestjs/common';
import { UnidadTemporalRepository } from '../../../domain/repositories/unidad-temporal.repository';
import { ObtenerUnidadesTemporalesDtoRequest } from '../../dto/unidadTemporal/obtener-unidades-temporales.dto-request';
import {
  ObtenerUnidadesTemporalesDtoResponse
} from '../../dto/unidadTemporal/obtener-unidades-temporales.dto-response';
import { CronogramaRepository } from '../../../domain/repositories/cronograma.repository';
import { ContenidoCronogramaRepository } from '../../../domain/repositories/contenido-cronograma.repository';


@Injectable()
export class ObtenerUnidadesTemporalesUseCase {

  constructor(private readonly unidadTemporalRepository: UnidadTemporalRepository,
              private readonly cronogramaRepository: CronogramaRepository,
              private readonly contenidoCronogramaRepository: ContenidoCronogramaRepository) {}

  async execute(idCronograma: string): Promise<ObtenerUnidadesTemporalesDtoResponse[]> {

    const cronograma = await this.cronogramaRepository.buscarPorId(idCronograma);
    if (!cronograma) {
      throw new Error('Cronograma no encontrado');
    }
    const unidadesTemporales = await this.unidadTemporalRepository.obtenerUnidadesTemporalesPorIdCronograma(idCronograma);
    if (unidadesTemporales.length === 0) return [];

    // Si el conteo falla, el error se propaga: nunca se responde con un cero falso.
    const cantidades =
      await this.contenidoCronogramaRepository.contarPorUnidadesTemporales(
        unidadesTemporales.map((unidad) => unidad.id_unidad_Temporal),
      );

    return ObtenerUnidadesTemporalesDtoResponse.respuesta(
      unidadesTemporales,
      cantidades,
    );
  }
}
