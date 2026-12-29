import type { ContextoTransaccional } from '../../../../shared/application/contracts/contexto-transaccional';
import type {
  ConsultaEstadoSos,
  EstadoSos,
} from '../../../../shared/application/contracts/estado-sos';

/** Lectura de M03 para otros módulos, sin contenido de la intervención. */
export abstract class EstadoSosPort {
  abstract consultar(entrada: ConsultaEstadoSos): Promise<EstadoSos>;

  /**
   * Lee el estado sobre `tx` e impide que comience una activación de SOS
   * mientras dure su candado. Devuelve null, sin esperar, si ya hay una
   * activación en curso: en ese caso no se debe entregar.
   */
  abstract consultarExcluyendoActivacion(
    entrada: ConsultaEstadoSos,
    tx: ContextoTransaccional,
  ): Promise<EstadoSos | null>;
}
