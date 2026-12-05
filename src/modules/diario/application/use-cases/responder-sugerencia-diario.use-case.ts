import { Injectable } from '@nestjs/common';
import { SugerenciasDiarioRepository } from '../../domain/repositories/sugerencias-diario.repository';
import {
  SugerenciaDiarioError,
  type RespuestaSugerenciaDiario,
  type SugerenciaRespondidaDiario,
} from '../../domain/results/sugerencia-diario';

@Injectable()
export class ResponderSugerenciaDiarioUseCase {
  constructor(private readonly sugerencias: SugerenciasDiarioRepository) {}

  async execute(
    idUsuario: string,
    idSugerencia: string,
    respuesta: RespuestaSugerenciaDiario,
  ): Promise<SugerenciaRespondidaDiario> {
    if (
      respuesta.estado === 'ACEPTADA' &&
      (respuesta.palabras.length < 1 ||
        respuesta.palabras.length > 3 ||
        new Set(respuesta.palabras).size !== respuesta.palabras.length)
    ) {
      throw new SugerenciaDiarioError('DIARIO_SUGERENCIA_INVALIDA');
    }
    return this.sugerencias.responder(idUsuario, idSugerencia, respuesta);
  }
}
