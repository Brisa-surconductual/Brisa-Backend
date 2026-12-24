import { Injectable } from '@nestjs/common';
import { RecursoAuditado } from '../../../domain/enums/recurso-auditado.enum';
import { SeguimientoIndividualRepository } from '../../../domain/repositories/seguimiento-individual.repository';
import type { ContextoAuditoria } from '../../../domain/results/contexto-auditoria';
import {
  ConsultaBitacoraNarrativaPort,
  type FiltroHistorialNarrativo,
  type PaginaHistorialNarrativo,
} from '../../../../gamificacion/application/ports/consulta-bitacora-narrativa.port';
import { AuditoriaService } from '../../services/auditoria.service';
import { consultarSeguimientoAuditado } from './consultar-seguimiento-auditado';

export type HistorialNarrativoParticipante = PaginaHistorialNarrativo & {
  codigo_participante: string;
};

/** RF-119: historial narrativo de un participante, en solo lectura y auditado. */
@Injectable()
export class ConsultarHistorialNarrativoUseCase {
  constructor(
    private readonly historial: ConsultaBitacoraNarrativaPort,
    private readonly repositorio: SeguimientoIndividualRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  execute(
    ctx: ContextoAuditoria,
    codigoParticipante: string,
    filtro: FiltroHistorialNarrativo,
  ): Promise<HistorialNarrativoParticipante | null> {
    return consultarSeguimientoAuditado<
      PaginaHistorialNarrativo,
      HistorialNarrativoParticipante
    >(this.auditoria, this.repositorio, ctx, codigoParticipante, {
      fuente: 'M06',
      recurso: RecursoAuditado.PROGRESION_NARRATIVA_INDIVIDUAL,
      consulta: 'HISTORIAL_NARRATIVO',
      obtener: (idParticipante) =>
        this.historial.deEstudiante(idParticipante, filtro),
      construir: (_tx, pagina) => ({
        codigo_participante: codigoParticipante,
        ...pagina,
      }),
    });
  }
}
