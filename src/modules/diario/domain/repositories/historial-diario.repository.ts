import type {
  FiltrosHistorialDiario,
  HistorialDiario,
} from '../results/historial-diario';

export abstract class HistorialDiarioRepository {
  abstract obtenerTamanoPagina(): Promise<number>;

  abstract listar(
    idUsuario: string,
    pagina: number,
    tamano: number,
    filtros: FiltrosHistorialDiario,
  ): Promise<Pick<HistorialDiario, 'items' | 'total'>>;
}
