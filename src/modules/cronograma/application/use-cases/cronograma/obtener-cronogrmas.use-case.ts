import { Injectable } from '@nestjs/common';
import { CronogramaRepository } from '../../../domain/repositories/cronograma.repository';
import { CohortesDeCronogramaPort } from '../../ports/cohortes-de-cronograma.port';
import { ObtenerCronogramasDtoResponse } from '../../dto/cronograma/obtener-cronogramas.dto-response';

@Injectable()
export class ObtenerCronogramasUseCase {
  constructor(
    private readonly cronogramaRepository: CronogramaRepository,
    private readonly cohortes: CohortesDeCronogramaPort,
  ) {}

  /**
   * Cada cronograma indica si es el base, a qué cohorte pertenece (si a
   * alguna) y el rango de su plantilla, para validar el periodo de la cohorte.
   */
  async execute(): Promise<ObtenerCronogramasDtoResponse[]> {
    const cronogramas = await this.cronogramaRepository.obtenerCronogramas();
    const ids = cronogramas.map(({ id_cronograma }) => id_cronograma);
    const [cohortes, rangos] = await Promise.all([
      this.cohortes.obtenerPorCronogramas(ids),
      this.cronogramaRepository.obtenerRangosPlantilla(ids),
    ]);
    return ObtenerCronogramasDtoResponse.respuesta(
      cronogramas,
      cohortes,
      rangos,
    );
  }
}
