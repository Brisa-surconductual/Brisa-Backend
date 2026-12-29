import type { ContextoTransaccional } from '../../../../shared/application/contracts/contexto-transaccional';
import type {
  ConsultaEstadoSos,
  EstadoSos,
} from '../../../../shared/application/contracts/estado-sos';

/** Lectura de M03 para otros módulos, sin contenido de la intervención. */
export abstract class EstadoSosPort {
  abstract consultar(entrada: ConsultaEstadoSos): Promise<EstadoSos>;

  /** La misma lectura, sobre la conexión de la transacción recibida. */
  abstract consultarEnTransaccion(
    entrada: ConsultaEstadoSos,
    tx: ContextoTransaccional,
  ): Promise<EstadoSos>;

  /**
   * Impide que comience una activación de SOS mientras dure el candado en `tx`.
   * Devuelve false, sin esperar, si ya hay una activación en curso.
   */
  abstract intentarExcluirActivacion(
    idUsuario: string,
    tx: ContextoTransaccional,
  ): Promise<boolean>;
}
