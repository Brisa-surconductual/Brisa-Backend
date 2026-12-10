import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';

const nombres = (unidades: readonly string[]) =>
  unidades.map((nombre) => `«${nombre}»`).join(', ');

export class UnidadConNodosFueraDeRangoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor(ultimoDia: number) {
    super(
      `La conversación de la unidad usa hasta el día ${ultimoDia}: la unidad no puede durar menos.`,
      'UNIDAD_CON_NODOS_FUERA_DE_RANGO',
    );
  }
}

export class UnidadConFlujoPublicadoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'La unidad temporal tiene una conversación publicada y no se puede eliminar.',
      'UNIDAD_CON_FLUJO_PUBLICADO',
    );
  }
}

export class ContenidoUsadoEnFlujoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO' as const;

  constructor() {
    super(
      'Un nodo de la conversación de la unidad usa este contenido. Quítalo del nodo antes de desvincularlo.',
      'CONTENIDO_USADO_EN_FLUJO',
    );
  }
}

export class UnidadesSinFlujoPublicadoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor(unidades: readonly string[]) {
    super(
      `Antes de activar el cronograma, publica la conversación de: ${nombres(unidades)}.`,
      'UNIDADES_SIN_FLUJO_PUBLICADO',
    );
  }
}

export class NodosFueraDeUnidadException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE' as const;

  constructor(unidades: readonly string[]) {
    super(
      `La conversación publicada tiene nodos en días que no existen en: ${nombres(unidades)}.`,
      'NODOS_FUERA_DE_UNIDAD',
    );
  }
}
