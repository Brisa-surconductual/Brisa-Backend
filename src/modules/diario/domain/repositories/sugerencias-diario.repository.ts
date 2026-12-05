import type {
  NubeSugeridaDiario,
  OcurrenciaSugerenciaDiario,
  RespuestaSugerenciaDiario,
  SugerenciaRespondidaDiario,
} from '../results/sugerencia-diario';

export abstract class SugerenciasDiarioRepository {
  abstract tieneConsentimiento(idUsuario: string): Promise<boolean>;

  abstract evaluar(
    idUsuario: string,
    ocurrencias: OcurrenciaSugerenciaDiario[],
    evaluarInactividad: boolean,
    ahora: Date,
  ): Promise<NubeSugeridaDiario | null>;

  abstract responder(
    idUsuario: string,
    idSugerencia: string,
    respuesta: RespuestaSugerenciaDiario,
  ): Promise<SugerenciaRespondidaDiario>;
}
