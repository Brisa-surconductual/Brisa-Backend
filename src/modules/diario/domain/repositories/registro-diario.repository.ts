import type {
  CatalogoEstadosEmocionales,
  ConfiguracionDiario,
  EntradaDiarioRegistrada,
  NuevaEntradaDiario,
} from '../results/registro-diario';

export abstract class RegistroDiarioRepository {
  abstract configuracion(idUsuario: string): Promise<ConfiguracionDiario>;
  abstract catalogo(idUsuario: string): Promise<CatalogoEstadosEmocionales>;
  abstract registrar(
    idUsuario: string,
    entrada: NuevaEntradaDiario,
  ): Promise<EntradaDiarioRegistrada>;
}
