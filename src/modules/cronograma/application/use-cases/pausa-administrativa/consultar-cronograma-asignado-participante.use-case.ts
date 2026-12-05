import { Injectable } from '@nestjs/common';
import { PausaAdministrativaRepository } from '../../../domain/repositories/pausa-administrativa.repository';
import { CronogramaAsignadoParticipanteDtoResponse } from '../../dto/pausaAdministrativa/cronograma-asignado-participante.dto-response';
import { PausaAdministrativaException } from '../../exceptions/pausa-administrativa.exception';

/** Cronograma asignado a un participante y su rango efectivo (RF-22B). */
@Injectable()
export class ConsultarCronogramaAsignadoParticipanteUseCase {
  constructor(
    private readonly pausaRepository: PausaAdministrativaRepository,
  ) {}

  async execute(
    idUsuario: string,
  ): Promise<CronogramaAsignadoParticipanteDtoResponse> {
    try {
      const participante =
        await this.pausaRepository.buscarCronogramaAsignado(idUsuario);

      if (!participante) {
        throw PausaAdministrativaException.participanteNoEncontrado();
      }

      return CronogramaAsignadoParticipanteDtoResponse.crear(participante);
    } catch (error: unknown) {
      if (error instanceof PausaAdministrativaException) {
        throw error;
      }

      throw PausaAdministrativaException.errorConsultaCronogramaAsignado(error);
    }
  }
}
