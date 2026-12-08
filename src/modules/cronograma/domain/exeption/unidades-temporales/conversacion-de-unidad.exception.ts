import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';

const conflicto = (codigo: string, message: string) => ({
  statusCode: 409,
  error: 'Conflict',
  codigo,
  message,
});

const noProcesable = (codigo: string, message: string) => ({
  statusCode: 422,
  error: 'Unprocessable Entity',
  codigo,
  message,
});

const nombres = (unidades: readonly string[]) =>
  unidades.map((nombre) => `«${nombre}»`).join(', ');

export class UnidadConNodosFueraDeRangoException extends ConflictException {
  constructor(ultimoDia: number) {
    super(
      conflicto(
        'UNIDAD_CON_NODOS_FUERA_DE_RANGO',
        `La conversación de la unidad usa hasta el día ${ultimoDia}: la unidad no puede durar menos.`,
      ),
    );
  }
}

export class UnidadConFlujoPublicadoException extends ConflictException {
  constructor() {
    super(
      conflicto(
        'UNIDAD_CON_FLUJO_PUBLICADO',
        'La unidad temporal tiene una conversación publicada y no se puede eliminar.',
      ),
    );
  }
}

export class ContenidoUsadoEnFlujoException extends ConflictException {
  constructor() {
    super(
      conflicto(
        'CONTENIDO_USADO_EN_FLUJO',
        'Un nodo de la conversación de la unidad usa este contenido. Quítalo del nodo antes de desvincularlo.',
      ),
    );
  }
}

export class UnidadesSinFlujoPublicadoException extends UnprocessableEntityException {
  constructor(unidades: readonly string[]) {
    super(
      noProcesable(
        'UNIDADES_SIN_FLUJO_PUBLICADO',
        `Antes de activar el cronograma, publica la conversación de: ${nombres(unidades)}.`,
      ),
    );
  }
}

export class NodosFueraDeUnidadException extends UnprocessableEntityException {
  constructor(unidades: readonly string[]) {
    super(
      noProcesable(
        'NODOS_FUERA_DE_UNIDAD',
        `La conversación publicada tiene nodos en días que no existen en: ${nombres(unidades)}.`,
      ),
    );
  }
}
