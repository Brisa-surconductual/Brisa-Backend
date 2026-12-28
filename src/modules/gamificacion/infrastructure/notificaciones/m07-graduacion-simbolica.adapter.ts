import { Injectable } from '@nestjs/common';
import type {
  EventoGraduacionSimbolica,
  GraduacionSilenciada,
} from '../../../../shared/application/contracts/graduacion-simbolica';
import {
  ORIGEN_GRADUACION_M06,
  SilenciarPorGraduacionUseCase,
} from '../../../notificaciones/application/use-cases/silenciar-por-graduacion.use-case';
import { GraduacionSimbolicaPort } from '../../application/ports/graduacion-simbolica.port';

@Injectable()
export class M07GraduacionSimbolicaAdapter extends GraduacionSimbolicaPort {
  constructor(private readonly silencio: SilenciarPorGraduacionUseCase) {
    super();
  }

  avisarGraduacion(
    evento: EventoGraduacionSimbolica,
  ): Promise<GraduacionSilenciada> {
    return this.silencio.execute(evento, ORIGEN_GRADUACION_M06);
  }
}
