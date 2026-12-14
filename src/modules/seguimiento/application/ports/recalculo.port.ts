import type { FuenteConsolidacion } from '../../domain/consolidacion-chat';

export interface RecalculoPort {
  encolar(
    idUsuario: string,
    fuente: FuenteConsolidacion,
    idSesion: string,
  ): Promise<void>;
}
