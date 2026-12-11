import type { DiagnosticoUnidad } from '../results/diagnostico-unidad';
import { DomainException } from './domain.exception';

export class UnidadTemporalFlujoNoEncontradaException extends DomainException {
  readonly tipo = 'NO_ENCONTRADO';

  constructor() {
    super(
      'La unidad temporal del flujo no existe.',
      'UNIDAD_TEMPORAL_NO_ENCONTRADA',
    );
  }
}

/** Solo los flujos grupales pertenecen a una unidad temporal. */
export class UnidadSoloGrupalException extends DomainException {
  readonly tipo = 'SOLICITUD_INVALIDA';

  constructor() {
    super(
      'La unidad temporal solo aplica a la modalidad GRUPAL.',
      'UNIDAD_SOLO_GRUPAL',
    );
  }
}

/** Sin unidad no se publica un flujo grupal ni se le asignan días a sus nodos. */
export class FlujoSinUnidadTemporalException extends DomainException {
  readonly tipo = 'NO_PROCESABLE';

  constructor() {
    super(
      'El flujo no está asociado a una unidad temporal.',
      'FLUJO_SIN_UNIDAD',
    );
  }
}

export class DiaUnidadFueraDeRangoException extends DomainException {
  readonly tipo = 'NO_PROCESABLE';

  constructor(diasUnidad: number) {
    super(
      `El día del nodo debe estar entre 1 y ${diasUnidad}, los días de la unidad temporal.`,
      'DIA_UNIDAD_FUERA_DE_RANGO',
      { dias_unidad: diasUnidad },
    );
  }
}

export class ContenidoFueraDeUnidadException extends DomainException {
  readonly tipo = 'NO_PROCESABLE';

  constructor() {
    super(
      'El contenido debe pertenecer a la unidad temporal del flujo y tener al menos un recurso para el chat.',
      'CONTENIDO_FUERA_DE_UNIDAD',
    );
  }
}

export class FlujoNoAjustadoAUnidadException extends DomainException {
  readonly tipo = 'NO_PROCESABLE';

  constructor(detalles: DiagnosticoUnidad) {
    super(
      'El árbol no se ajusta a su unidad temporal: revisa los días, las transiciones y los contenidos señalados.',
      'FLUJO_NO_AJUSTADO_A_UNIDAD',
      detalles,
    );
  }
}

/** El programa del estudiante aún no llega a su primera unidad. */
export class UnidadNoIniciadaException extends DomainException {
  readonly tipo = 'CONFLICTO';

  constructor(fechaApertura: Date) {
    super('Tu programa todavía no ha comenzado.', 'UNIDAD_NO_INICIADA', {
      habilita_aprox: fechaApertura.toISOString(),
    });
  }
}

/** Los flujos grupales nuevos pertenecen siempre a una unidad temporal. */
export class UnidadTemporalRequeridaException extends DomainException {
  readonly tipo = 'SOLICITUD_INVALIDA';

  constructor() {
    super(
      'El flujo grupal debe pertenecer a una unidad temporal.',
      'UNIDAD_TEMPORAL_REQUERIDA',
    );
  }
}
