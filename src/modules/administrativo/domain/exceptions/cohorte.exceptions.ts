import type { EstadoCohorte } from '../enums/estado-cohorte.enum';
import { AdministrativoDomainException } from './domain.exception';

/** RF-124: la fecha de fin del programa es anterior a la de inicio. */
export class FechasCohorteInvalidasException extends AdministrativoDomainException {
  readonly tipo = 'SOLICITUD_INVALIDA';

  constructor() {
    super(
      'La fecha de finalización del programa no puede ser anterior a la fecha de inicio.',
      'FECHAS_COHORTE_INVALIDAS',
    );
  }
}

/**
 * El programa de la cohorte ya empezó: mover su fecha de inicio haría saltar
 * de unidad a todos sus participantes.
 */
export class FechaInicioCohorteNoEditableException extends AdministrativoDomainException {
  readonly tipo = 'CONFLICTO';

  constructor(nombreCohorte: string, fechaInicio: string) {
    super(
      `La cohorte «${nombreCohorte}» empezó el ${fechaInicio}: su fecha de inicio solo se podía cambiar antes de que empezara el programa.`,
      'FECHA_INICIO_COHORTE_NO_EDITABLE',
      { nombre_cohorte: nombreCohorte, fecha_inicio_programa: fechaInicio },
    );
  }
}

/**
 * Los participantes recorren la plantilla del cronograma desde la fecha de
 * inicio de la cohorte: el programa debe durar lo mismo que la plantilla.
 */
export class FechasCohorteNoCoincidenCronogramaException extends AdministrativoDomainException {
  readonly tipo = 'NO_PROCESABLE';

  constructor(
    nombreCronograma: string,
    duracionDias: number,
    fechaInicio: string,
    fechaFinEsperada: string,
  ) {
    super(
      `Las fechas no coinciden con el cronograma «${nombreCronograma}», que dura ${duracionDias} días, de la primera a la última unidad (ambas incluidas): si el programa inicia el ${fechaInicio}, debe terminar el ${fechaFinEsperada}.`,
      'FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA',
      {
        nombre_cronograma: nombreCronograma,
        duracion_dias: duracionDias,
        fecha_inicio_programa: fechaInicio,
        fecha_fin_esperada: fechaFinEsperada,
      },
    );
  }
}

/** RF-124: el cambio de estado solicitado no sigue el ciclo de vida de la cohorte. */
export class TransicionCohorteInvalidaException extends AdministrativoDomainException {
  readonly tipo = 'CONFLICTO';

  constructor(actual: EstadoCohorte, destino: EstadoCohorte) {
    super(
      'La cohorte ya no está en un estado que permita esta acción.',
      'TRANSICION_COHORTE_INVALIDA',
      { estado_actual: actual, estado_destino: destino },
    );
  }
}
