import { UnidadesTemporalesChatPort } from '../../../../cronograma/application/ports/unidades-temporales-chat.port';
import { UnidadFlujoService } from '../../services/unidad-flujo.service';

interface UnidadPrueba {
  existe?: boolean;
  dias?: number;
  esPrimera?: boolean;
  contenidos?: string[];
}

/** Cronograma de prueba: por defecto, primera unidad de 7 días sin contenidos. */
export function unidadesPrueba({
  existe = true,
  dias = 7,
  esPrimera = true,
  contenidos = [],
}: UnidadPrueba = {}): UnidadesTemporalesChatPort {
  return {
    buscar: (idUnidadTemporal) =>
      Promise.resolve(existe ? { idUnidadTemporal, dias, esPrimera } : null),
    contenidosDelChat: () => Promise.resolve(new Set(contenidos)),
    unidadesDelUsuario: () => Promise.resolve([]),
    aperturaDia: () => Promise.resolve(null),
  };
}

export function unidadFlujoPrueba(unidad?: UnidadPrueba): UnidadFlujoService {
  return new UnidadFlujoService(unidadesPrueba(unidad));
}
