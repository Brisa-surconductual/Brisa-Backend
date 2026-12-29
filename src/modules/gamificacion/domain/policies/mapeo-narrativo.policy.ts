import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
import { EstadoMapeo } from '../enums/estado-mapeo.enum';
import type { FaseNarrativa } from '../enums/fase-narrativa.enum';
import { ReglaGamificacionException } from '../exceptions/regla-gamificacion.exception';
import {
  validarSecuencia,
  type PosicionSemana,
} from './contenido-capitulo.policy';

export interface Vinculo {
  unidad: string;
  capitulo: string;
  orden: number;
  estado?: EstadoMapeo;
}

export interface PropuestaMapeo {
  cronograma?: string;
  reemplazar?: boolean;
  vinculos: Vinculo[];
}

export interface PosicionCapitulo extends PosicionSemana {
  codigoFase: FaseNarrativa;
  estadoContenido: string | null;
}

export interface ContextoMapeo {
  unidades: {
    id_unidad_temporal: string;
    id_cronograma: string;
    nombre_unidad: string;
    orden_unidad: number;
    tiene_historia: boolean;
  }[];
  posiciones: PosicionCapitulo[];
  actuales: Vinculo[];
}

export class ErrorMapeo extends ExcepcionDominio {
  constructor(
    readonly tipo: 'NO_ENCONTRADO' | 'NO_PROCESABLE' | 'FALLO_INTERNO',
    mensaje: string,
    readonly detalle?: string,
  ) {
    super(mensaje, 'MAPEO_NARRATIVO', detalle);
  }
}

function invalido(detalle: string): never {
  throw new ErrorMapeo(
    'NO_PROCESABLE',
    'La configuración de mapeo propuesta no es válida. Verifique que se respete la linealidad narrativa y las restricciones de la versión actual del programa.',
    detalle,
  );
}

function inexistente(id: string): never {
  throw new ErrorMapeo(
    'NO_ENCONTRADO',
    'No se encontró la unidad temporal o el capítulo narrativo especificado para realizar el mapeo.',
    id,
  );
}

export function prepararMapeo(
  contexto: ContextoMapeo,
  propuesta: PropuestaMapeo,
) {
  const unidades = new Map(
    contexto.unidades.map((u) => [u.id_unidad_temporal, u]),
  );
  const capitulos = new Set(contexto.posiciones.map((p) => p.id));
  const porCapituloActual = new Map(
    contexto.actuales.map((v) => [v.capitulo, v]),
  );
  const usadas = new Set<string>();
  const asignados = new Set<string>();
  let cronograma = propuesta.cronograma;
  if (propuesta.reemplazar && !cronograma)
    invalido('Indique el cronograma cuyo mapeo desea reemplazar.');
  const vinculos = propuesta.vinculos.map((v) => {
    const unidad = unidades.get(v.unidad);
    if (!unidad) inexistente(v.unidad);
    if (!unidad.tiene_historia)
      throw new ErrorMapeo(
        'NO_PROCESABLE',
        'La unidad temporal no está marcada con historia.',
        v.unidad,
      );
    if (!capitulos.has(v.capitulo)) inexistente(v.capitulo);
    cronograma ??= unidad.id_cronograma;
    if (unidad.id_cronograma !== cronograma)
      invalido('Todas las unidades deben pertenecer al mismo cronograma.');
    if (usadas.has(v.unidad) || asignados.has(v.capitulo))
      invalido('Cada unidad y cada capítulo solo pueden aparecer una vez.');
    if (v.orden !== 1)
      invalido(
        'El orden de ejecución debe ser 1 para un único capítulo por unidad.',
      );
    usadas.add(v.unidad);
    asignados.add(v.capitulo);
    const publicado = contexto.posiciones.some(
      (p) => p.id === v.capitulo && p.estadoContenido === 'PUBLICADO',
    );
    const estado =
      v.estado ??
      porCapituloActual.get(v.capitulo)?.estado ??
      (publicado ? EstadoMapeo.ACTIVO : EstadoMapeo.BORRADOR);
    return { ...v, estado, unidadTemporal: unidad };
  });
  if (!cronograma || (!propuesta.reemplazar && !vinculos.length))
    invalido(
      'Indique los vínculos a actualizar o solicite un reemplazo explícito.',
    );
  if (!contexto.unidades.some((u) => u.id_cronograma === cronograma))
    inexistente(cronograma);
  if (
    contexto.actuales.some(
      (v) =>
        asignados.has(v.capitulo) &&
        unidades.get(v.unidad)?.id_cronograma !== cronograma,
    )
  )
    invalido('Un capítulo ya está asociado a otro cronograma.');

  const anteriores = contexto.actuales.filter(
    (v) => unidades.get(v.unidad)?.id_cronograma === cronograma,
  );
  if (!propuesta.reemplazar) {
    for (const anterior of anteriores) {
      if (usadas.has(anterior.unidad) || asignados.has(anterior.capitulo))
        continue;
      const unidadTemporal = unidades.get(anterior.unidad)!;
      if (!unidadTemporal.tiene_historia)
        invalido(
          'Hay un vínculo con una unidad sin historia. Corrija el mapeo del cronograma.',
        );
      vinculos.push({ ...anterior, estado: anterior.estado!, unidadTemporal });
      asignados.add(anterior.capitulo);
    }
  }

  // La propuesta sustituye las posiciones del cronograma antes de comprobar la secuencia.
  const porCapitulo = new Map(vinculos.map((v) => [v.capitulo, v]));
  const posiciones = contexto.posiciones.map((p) => {
    const vinculo = porCapitulo.get(p.id);
    if (vinculo)
      return { ...p, cronograma, unidad: vinculo.unidadTemporal.orden_unidad };
    return p.cronograma === cronograma ? { ...p, unidad: null } : p;
  });
  try {
    for (const posicion of posiciones) {
      if (asignados.has(posicion.id)) validarSecuencia(posicion, posiciones);
    }
  } catch (error) {
    if (error instanceof ReglaGamificacionException) invalido(error.message);
    throw error;
  }
  vinculos.sort(
    (a, b) => a.unidadTemporal.orden_unidad - b.unidadTemporal.orden_unidad,
  );
  return { cronograma, vinculos, anteriores };
}
