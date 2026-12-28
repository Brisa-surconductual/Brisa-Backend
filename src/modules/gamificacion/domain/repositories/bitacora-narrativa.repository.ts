import type { RegistroBitacora } from '../entities/registro-bitacora.entity';
import type { TipoEventoNarrativo } from '../enums/tipo-evento-narrativo.enum';

export interface FiltroHistorial {
  tipoEvento?: TipoEventoNarrativo;
  desde?: Date;
  hasta?: Date;
  offset: number;
  limit: number;
}

export interface PaginaHistorial {
  total: number;
  registros: RegistroBitacora[];
}

/** RF-119: bitácora narrativa de solo inserción. */
export abstract class BitacoraNarrativaRepository {
  /** Idempotente: un `idRegistro` ya guardado no se duplica ni se toca. */
  abstract insertar(registro: RegistroBitacora): Promise<void>;

  abstract listarDeEstudiante(
    idUsuario: string,
    filtro: FiltroHistorial,
  ): Promise<PaginaHistorial>;

  abstract listarGestionBrisa(
    filtro: FiltroHistorial,
  ): Promise<PaginaHistorial>;
}
