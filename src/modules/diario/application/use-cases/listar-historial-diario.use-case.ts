import { Injectable } from '@nestjs/common';
import { ConsultaHistorialInvalidaError } from '../../domain/exceptions/consulta-historial-invalida.error';
import { HistorialDiarioRepository } from '../../domain/repositories/historial-diario.repository';
import type {
  FiltrosHistorialDiario,
  HistorialDiario,
} from '../../domain/results/historial-diario';

export interface ConsultaHistorialDiario extends FiltrosHistorialDiario {
  offset: number;
  limit: number | null;
}

const MAXIMO_ENTERO_SQL = 2_147_483_647;

@Injectable()
export class ListarHistorialDiarioUseCase {
  constructor(private readonly historial: HistorialDiarioRepository) {}

  async execute(
    idUsuario: string,
    consulta: ConsultaHistorialDiario,
  ): Promise<HistorialDiario> {
    const { offset, limit: solicitado, ...filtros } = consulta;
    const limit = solicitado ?? (await this.historial.obtenerTamanoPagina());
    const pagina = offset / limit + 1;
    if (
      offset > MAXIMO_ENTERO_SQL ||
      !Number.isInteger(pagina) ||
      pagina > MAXIMO_ENTERO_SQL
    ) {
      throw new ConsultaHistorialInvalidaError();
    }

    const resultado = await this.historial.listar(
      idUsuario,
      pagina,
      limit,
      filtros,
    );
    return { ...resultado, offset, limit };
  }
}
