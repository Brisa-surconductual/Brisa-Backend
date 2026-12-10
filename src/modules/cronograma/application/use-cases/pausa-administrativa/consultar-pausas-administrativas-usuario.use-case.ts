import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';
import { Injectable } from '@nestjs/common';
import { ConsultaPausasAdministrativasException } from '../../ports/consulta-pausas-administrativas.exception';
import { PausaAdministrativaRepository } from '../../../domain/repositories/pausa-administrativa.repository';
import {
  PausaAdministrativaDtoResponse,
  type PausaAdministrativaConCohorteDtoResponse,
} from '../../dto/pausaAdministrativa/pausa-administrativa.dto-response';

import { CohorteParticipantePort } from '../../../../../shared/application/ports/cohorte-participante.port';

@Injectable()
export class ConsultarPausasAdministrativasUsuarioUseCase {
  constructor(
    private readonly pausaRepository: PausaAdministrativaRepository,
    private readonly cohortes: CohorteParticipantePort,
  ) {}

  async execute(
    idUsuario: string,
    fechaConsulta: Date = new Date(),
  ): Promise<PausaAdministrativaConCohorteDtoResponse[]> {
    try {
      const pausas = await this.pausaRepository.listarPorUsuario(
        idUsuario,
        fechaConsulta,
      );

      const cohorte =
        (await this.cohortes.porIdsUsuario([idUsuario])).get(idUsuario) ?? null;

      return pausas.map((pausa) => ({
        ...PausaAdministrativaDtoResponse.crear(pausa),
        cohorte,
      }));
    } catch (error: unknown) {
      if (error instanceof ExcepcionDominio) {
        throw error;
      }

      throw new ConsultaPausasAdministrativasException(error);
    }
  }
}
