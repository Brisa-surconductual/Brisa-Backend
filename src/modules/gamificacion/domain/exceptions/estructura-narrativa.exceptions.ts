import { ExcepcionDominio } from '../../../../shared/domain/exceptions';

export class CapituloEnUsoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO';

  constructor() {
    super(
      'No es posible modificar un capítulo que ya ha sido completado por usuarios del programa.',
      'CAPITULO_EN_USO',
    );
  }
}

export class CapituloBloqueadoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO';

  constructor() {
    super(
      'No es posible modificar un capítulo de un cronograma publicado.',
      'CAPITULO_BLOQUEADO',
    );
  }
}

export class CapituloConDependenciasException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO';

  constructor() {
    super(
      'No es posible eliminar un capítulo que ya tiene contenido o una semana asignada.',
      'CAPITULO_CON_DEPENDENCIAS',
    );
  }
}

export class OrdenDuplicadoException extends ExcepcionDominio {
  readonly tipo = 'CONFLICTO';

  constructor() {
    super(
      'Ya existe un capítulo con ese orden dentro de la fase seleccionada.',
      'ORDEN_DUPLICADO',
    );
  }
}

export class CapituloNoEncontradoException extends ExcepcionDominio {
  readonly tipo = 'NO_ENCONTRADO';

  constructor() {
    super('El capítulo no existe.', 'CAPITULO_NO_ENCONTRADO');
  }
}

export class SinUnidadesConHistoriaException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE';

  constructor() {
    super(
      'Debe existir al menos una unidad temporal marcada con historia antes de definir capítulos narrativos.',
      'SIN_UNIDADES_CON_HISTORIA',
    );
  }
}

export class OrdenDeFaseIncompletoException extends ExcepcionDominio {
  readonly tipo = 'NO_PROCESABLE';

  constructor() {
    super(
      'El orden debe incluir, una sola vez, todos los capítulos de la fase.',
      'ORDEN_DE_FASE_INCOMPLETO',
    );
  }
}
