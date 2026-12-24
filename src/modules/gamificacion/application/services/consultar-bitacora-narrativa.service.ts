import { Injectable } from '@nestjs/common';
import {
  BitacoraNarrativaRepository,
  type FiltroHistorial,
  type PaginaHistorial,
} from '../../domain/repositories/bitacora-narrativa.repository';
import {
  ConsultaBitacoraNarrativaPort,
  type PaginaHistorialNarrativo,
} from '../ports/consulta-bitacora-narrativa.port';

@Injectable()
export class ConsultarBitacoraNarrativaService extends ConsultaBitacoraNarrativaPort {
  constructor(private readonly bitacora: BitacoraNarrativaRepository) {
    super();
  }

  async deEstudiante(
    idUsuario: string,
    filtro: FiltroHistorial,
  ): Promise<PaginaHistorialNarrativo> {
    const pagina = await this.bitacora.listarDeEstudiante(idUsuario, filtro);
    return this.responder(pagina, filtro);
  }

  async deGestionBrisa(
    filtro: FiltroHistorial,
  ): Promise<PaginaHistorialNarrativo> {
    const pagina = await this.bitacora.listarGestionBrisa(filtro);
    return this.responder(pagina, filtro);
  }

  private responder(
    { total, registros }: PaginaHistorial,
    { offset, limit }: FiltroHistorial,
  ): PaginaHistorialNarrativo {
    return {
      total,
      offset,
      limit,
      registros: registros.map(({ datos }) => ({
        id_evento: datos.idRegistro,
        tipo_evento: datos.tipoEvento,
        id_recurso_narrativo: datos.idRecursoNarrativo,
        estado_anterior: datos.estadoAnterior,
        estado_nuevo: datos.estadoNuevo,
        marca_temporal: datos.marcaTemporal.toISOString(),
      })),
    };
  }
}
