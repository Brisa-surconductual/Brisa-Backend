import { Injectable } from '@nestjs/common';
import {
  ConsultaBitacoraNarrativaPort,
  type FiltroHistorialNarrativo,
  type PaginaHistorialNarrativo,
} from '../../../../gamificacion/application/ports/consulta-bitacora-narrativa.port';

/** RF-119: cambios administrativos sobre Brisa; no hay datos de estudiantes. */
@Injectable()
export class ConsultarHistorialBrisaUseCase {
  constructor(private readonly bitacora: ConsultaBitacoraNarrativaPort) {}

  execute(filtro: FiltroHistorialNarrativo): Promise<PaginaHistorialNarrativo> {
    return this.bitacora.deGestionBrisa(filtro);
  }
}
