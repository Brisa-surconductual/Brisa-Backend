import type { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';
import type { FiltroHistorial } from '../../domain/repositories/bitacora-narrativa.repository';

export { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';

export type FiltroHistorialNarrativo = FiltroHistorial;

/** Un cambio de la historia o de Brisa, sin identificadores de usuario ni de sesión. */
export interface RegistroHistorialNarrativo {
  id_evento: string;
  tipo_evento: TipoEventoNarrativo;
  id_recurso_narrativo: string | null;
  estado_anterior: Readonly<Record<string, unknown>> | null;
  estado_nuevo: Readonly<Record<string, unknown>> | null;
  marca_temporal: string;
}

export interface PaginaHistorialNarrativo {
  total: number;
  offset: number;
  limit: number;
  registros: RegistroHistorialNarrativo[];
}

/**
 * RF-119: lectura de la bitácora narrativa que M-06 publica. No autoriza: quien
 * la expone exige sesión, rol y permiso individual.
 */
export abstract class ConsultaBitacoraNarrativaPort {
  abstract deEstudiante(
    idUsuario: string,
    filtro: FiltroHistorialNarrativo,
  ): Promise<PaginaHistorialNarrativo>;

  abstract deGestionBrisa(
    filtro: FiltroHistorialNarrativo,
  ): Promise<PaginaHistorialNarrativo>;
}
