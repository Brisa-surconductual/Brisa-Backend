import { EstadoEstructura } from '../enums/estado-estructura.enum';
import {
  CapituloBloqueadoException,
  CapituloEnUsoException,
} from '../exceptions/estructura-narrativa.exceptions';

export function calcularEstadoEstructura({
  completado,
  publicado,
}: {
  completado: boolean;
  publicado: boolean;
}): EstadoEstructura {
  if (completado) return EstadoEstructura.EN_USO;
  return publicado
    ? EstadoEstructura.BLOQUEADO_PARA_EDICION
    : EstadoEstructura.DEFINIDO;
}

export function exigirModificable(estado: EstadoEstructura): void {
  if (estado === EstadoEstructura.EN_USO) throw new CapituloEnUsoException();
  if (estado === EstadoEstructura.BLOQUEADO_PARA_EDICION) {
    throw new CapituloBloqueadoException();
  }
}
