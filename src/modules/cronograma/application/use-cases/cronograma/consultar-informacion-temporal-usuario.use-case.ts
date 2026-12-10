import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';
import { Injectable } from '@nestjs/common';
import { ConsultaInformacionTemporalException } from '../../ports/consulta-informacion-temporal.exception';
import { InformacionTemporalUsuarioRepository } from '../../../domain/repositories/informacion-temporal-usuario.repository';
import { InformacionTemporalUsuarioDtoResponse } from '../../dto/informacionTemporal/informacion-temporal-usuario.dto-response';

import { CohorteParticipantePort } from '../../../../../shared/application/ports/cohorte-participante.port';

@Injectable()
export class ConsultarInformacionTemporalUsuarioUseCase {
  constructor(
    private readonly informacionTemporalRepository: InformacionTemporalUsuarioRepository,
    private readonly cohortes: CohorteParticipantePort,
  ) {}

  async execute(
    idUsuario: string,
    fechaConsulta: Date = new Date(),
  ): Promise<InformacionTemporalUsuarioDtoResponse> {
    try {
      const informacion = await this.informacionTemporalRepository.consultar(
        idUsuario,
        fechaConsulta,
      );

      const cohortes = await this.cohortes.porIdsUsuario([idUsuario]);

      return InformacionTemporalUsuarioDtoResponse.crear(
        informacion,
        cohortes.get(idUsuario) ?? null,
      );
    } catch (error: unknown) {
      if (error instanceof ExcepcionDominio) {
        throw error;
      }

      throw new ConsultaInformacionTemporalException(error);
    }
  }
}
