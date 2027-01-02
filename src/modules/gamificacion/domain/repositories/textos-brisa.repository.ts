import type { ActorAuditoria } from '../../../../shared/application/ports/auditoria-administrativa.port';
import type { TextoBrisa } from '../entities/texto-brisa.entity';
import type { FraseBrisa } from '../policies/voz-brisa.policy';
import type { ResultadoValidacionLenguaje } from '../enums/resultado-validacion-lenguaje.enum';

export type ContextoVoz = Pick<FraseBrisa, 'situacion' | 'canal'>;
export type ValidarFrase = (frase: FraseBrisa) => ResultadoValidacionLenguaje;

export abstract class TextosBrisaRepository {
  abstract guardar(
    actor: ActorAuditoria,
    frase: FraseBrisa,
    resultado: ResultadoValidacionLenguaje,
    idAnterior?: string,
  ): Promise<TextoBrisa>;
  abstract publicar(
    actor: ActorAuditoria,
    id: string,
    validar: ValidarFrase,
    restaurar?: number,
  ): Promise<TextoBrisa>;
  abstract resolver(
    contexto: ContextoVoz,
    validar: ValidarFrase,
  ): Promise<TextoBrisa | null>;
  abstract listar(): Promise<TextoBrisa[]>;
  abstract alertas(): Promise<(ContextoVoz & { detectadaEn: Date })[]>;
}

export class ErrorTextoBrisa extends Error {
  constructor(
    readonly estado: 404 | 409 | 422 | 503,
    mensaje: string,
  ) {
    super(mensaje);
  }
}
