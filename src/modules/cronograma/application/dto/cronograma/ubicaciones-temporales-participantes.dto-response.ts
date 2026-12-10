import { PaginaUbicacionesTemporalesParticipantes } from '../../../domain/repositories/ubicaciones-temporales-participantes.repository';
import { UbicacionTemporalParticipanteDtoResponse } from './ubicacion-temporal-participante.dto-response';

import type { CohorteParticipante } from '../../../../../shared/application/ports/cohorte-participante.port';

export class UbicacionesTemporalesParticipantesDtoResponse {
  total!: number;
  page!: number;
  page_size!: number;
  participantes!: UbicacionTemporalParticipanteDtoResponse[];

  static crear(
    resultado: PaginaUbicacionesTemporalesParticipantes,
    page: number,
    pageSize: number,
    cohortes: ReadonlyMap<string, CohorteParticipante>,
  ): UbicacionesTemporalesParticipantesDtoResponse {
    return {
      total: resultado.total,
      page,
      page_size: pageSize,
      participantes: resultado.participantes.map((participante) =>
        UbicacionTemporalParticipanteDtoResponse.crear(
          participante,
          cohortes.get(participante.idUsuario) ?? null,
        ),
      ),
    };
  }
}
