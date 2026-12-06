import { Injectable } from '@nestjs/common';
import { HistorialDiarioRepository } from '../../domain/repositories/historial-diario.repository';
import type {
  FiltrosHistorialDiario,
  HistorialDiario,
} from '../../domain/results/historial-diario';
import { HistorialDiarioException } from '../exceptions/historial-diario.exception';

/** La página llega como `pagina` (RF-47) u `offset` (frontend), nunca ambos. */
export interface ConsultaHistorialDiario extends FiltrosHistorialDiario {
  pagina: number | null;
  offset: number | null;
}

const MAXIMO_ENTERO_SQL = 2_147_483_647;

@Injectable()
export class ListarHistorialDiarioUseCase {
  constructor(private readonly historial: HistorialDiarioRepository) {}

  async execute(
    idUsuario: string,
    consulta: ConsultaHistorialDiario,
  ): Promise<HistorialDiario> {
    if (!(await this.historial.tieneConsentimiento(idUsuario))) {
      throw new HistorialDiarioException('DIARIO_CONSENTIMIENTO_NO_VIGENTE');
    }

    const { pagina: solicitada, offset: desplazamiento, ...filtros } = consulta;
    // RF-47: el tamaño de página sale de la configuración centralizada.
    const limit = await this.historial.obtenerTamanoPagina();
    const pagina = solicitada ?? (desplazamiento ?? 0) / limit + 1;
    const offset = (pagina - 1) * limit;
    if (
      !Number.isInteger(pagina) ||
      pagina > MAXIMO_ENTERO_SQL ||
      offset > MAXIMO_ENTERO_SQL
    ) {
      throw new HistorialDiarioException('DIARIO_CONSULTA_INVALIDA');
    }

    const { items, total } = await this.historial.listar(
      idUsuario,
      pagina,
      limit,
      filtros,
    );
    const totalPaginas = Math.ceil(total / limit);
    return {
      items,
      total,
      offset,
      limit,
      pagina,
      total_paginas: totalPaginas,
      tiene_pagina_anterior: pagina > 1,
      tiene_pagina_siguiente: pagina < totalPaginas,
    };
  }
}
