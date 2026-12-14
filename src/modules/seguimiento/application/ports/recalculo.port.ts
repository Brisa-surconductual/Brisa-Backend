import type { FuenteConsolidacion } from '../../domain/consolidacion-chat';

export type FuenteRecalculo = FuenteConsolidacion | 'NUEVA_ENTRADA_DIARIO';

export interface RecalculoPort {
  encolar(
    idUsuario: string,
    fuente: FuenteRecalculo,
    idRegistro: string | null,
  ): Promise<void>;
}
