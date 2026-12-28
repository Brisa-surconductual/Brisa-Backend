import type {
  ConsultaEstadoSos,
  EstadoSos,
} from '../../../../shared/application/contracts/estado-sos';

/** Lectura de M03 para otros módulos, sin contenido de la intervención. */
export abstract class EstadoSosPort {
  abstract consultar(entrada: ConsultaEstadoSos): Promise<EstadoSos>;
}
