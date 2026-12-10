import { Injectable } from '@nestjs/common';
import { PausaAdministrativaRepository } from '../../../domain/repositories/pausa-administrativa.repository';
import { CronogramaAsignadoParticipanteDtoResponse } from '../../dto/pausaAdministrativa/cronograma-asignado-participante.dto-response';
import { PausaAdministrativaException } from '../../exceptions/pausa-administrativa.exception';

import { CohorteParticipantePort } from '../../../../../shared/application/ports/cohorte-participante.port';

import type { CohorteParticipante } from '../../../../../shared/application/ports/cohorte-participante.port';

/** Cronograma asignado a un participante y su rango efectivo (RF-22B). */
@Injectable()
export class ConsultarCronogramaAsignadoParticipanteUseCase {
  constructor(
    private readonly pausaRepository: PausaAdministrativaRepository,
    private readonly cohortes: CohorteParticipantePort,
  ) {}

  async execute(idUsuario: string): Promise<
    CronogramaAsignadoParticipanteDtoResponse & {
      cohorte: CohorteParticipante | null;
    }
  > {
    try {
      const participante =
        await this.pausaRepository.buscarCronogramaAsignado(idUsuario);

      if (!participante) {
        throw PausaAdministrativaException.participanteNoEncontrado();
      }

      const cohortes = await this.cohortes.porIdsUsuario([idUsuario]);

      return {
        ...CronogramaAsignadoParticipanteDtoResponse.crear(participante),
        cohorte: cohortes.get(idUsuario) ?? null,
      };
    } catch (error: unknown) {
      if (error instanceof PausaAdministrativaException) {
        throw error;
      }

      throw PausaAdministrativaException.errorConsultaCronogramaAsignado(error);
    }
  }
}
