import type {
  CambioParametroSeguimiento,
  ParametroSeguimiento,
  TipoParametro,
  ValorParametro,
} from '../parametros-seguimiento';

export interface SolicitudActualizarParametro {
  tipo: TipoParametro;
  valorNuevo: ValorParametro;
  valorAnteriorEsperado: unknown;
  idAdministrativo: string;
}

export abstract class ParametrosSeguimientoRepository {
  abstract listar(): Promise<ParametroSeguimiento[]>;
  abstract obtener(tipo: TipoParametro): Promise<ParametroSeguimiento | null>;
  abstract actualizar(
    solicitud: SolicitudActualizarParametro,
  ): Promise<CambioParametroSeguimiento>;
}
