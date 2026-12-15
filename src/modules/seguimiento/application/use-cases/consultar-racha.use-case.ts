import { Injectable } from '@nestjs/common';
import { RachaRepository } from '../ports/racha.repository';

/** `GET /seguimiento/me/racha`: lee lo persistido; nunca recalcula (RF-59). */
@Injectable()
export class ConsultarRachaUseCase {
  constructor(private readonly repositorio: RachaRepository) {}

  async execute(idUsuario: string) {
    const { fecha_ultimo_calculo, ...racha } =
      await this.repositorio.leer(idUsuario);
    return {
      racha_activa: racha.racha_activa,
      estado_racha: racha.estado_racha,
      maximo_historico_racha: racha.maximo_historico_racha,
      fecha_ultimo_consumo: racha.fecha_ultimo_consumo,
      fecha_ultima_ruptura: racha.fecha_ultima_ruptura,
      causa_ultima_ruptura: racha.causa_ultima_ruptura,
      estado_indicador: racha.estado_indicador,
      fecha_ultimo_calculo: fecha_ultimo_calculo?.toISOString() ?? null,
    };
  }
}
