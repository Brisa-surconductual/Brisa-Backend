import type { EstadoCohorte } from '../../enums/estado-cohorte.enum';
import {
  FechaInicioCohorteNoEditableException,
  FechasCohorteNoCoincidenCronogramaException,
  FechasCohorteInvalidasException,
  TransicionCohorteInvalidaException,
} from '../../exceptions/cohorte.exceptions';
import {
  diasEntre,
  esRangoFechasProgramaValido,
  programaYaEmpezo,
  sumarDias,
} from '../../value-objects/rango-fechas-programa.vo';
import { esTransicionCohortePermitida } from '../../value-objects/transicion-estado-cohorte.vo';

/** Datos editables de una cohorte (RF-124). */
export interface DatosCohorte {
  nombre_cohorte: string;
  fecha_inicio_programa: string;
  fecha_fin_programa: string;
  id_cronograma: string;
}

/** Cohorte de participantes asociada a un cronograma psicoeducativo (RF-124). */
export interface Cohorte extends DatosCohorte {
  id_cohorte: string;
  estado: EstadoCohorte;
  fecha_actualizacion: string;
}

/** Exige que el programa de la cohorte no termine antes de empezar. */
export function validarFechasCohorte(datos: DatosCohorte): void {
  if (
    !esRangoFechasProgramaValido(
      datos.fecha_inicio_programa,
      datos.fecha_fin_programa,
    )
  ) {
    throw new FechasCohorteInvalidasException();
  }
}

/**
 * Los participantes activos siguen el cronograma desde la fecha de inicio de
 * la cohorte: esa fecha solo se mueve mientras el programa no haya empezado.
 */
export function validarCambioFechaInicio(
  actual: Pick<Cohorte, 'nombre_cohorte' | 'fecha_inicio_programa'>,
  nueva: string,
  hoy: string,
): void {
  const { nombre_cohorte, fecha_inicio_programa } = actual;
  if (
    nueva !== fecha_inicio_programa &&
    programaYaEmpezo(fecha_inicio_programa, hoy)
  ) {
    throw new FechaInicioCohorteNoEditableException(
      nombre_cohorte,
      fecha_inicio_programa,
    );
  }
}

/** Rango de la plantilla de un cronograma: de su primera a su última unidad. */
export interface PlantillaCronograma {
  nombre: string;
  inicio: string;
  fin: string;
}

/**
 * El programa de la cohorte dura lo mismo que la plantilla de su cronograma:
 * `fecha_fin_programa` = `fecha_inicio_programa` + (fin - inicio de la plantilla).
 * Ambos fines son el último día (inclusivo), así que la plantilla dura
 * (fin - inicio + 1) días; es el número que se muestra en el mensaje.
 */
export function validarFechasSegunPlantilla(
  datos: Pick<DatosCohorte, 'fecha_inicio_programa' | 'fecha_fin_programa'>,
  plantilla: PlantillaCronograma,
): void {
  const duracion = diasEntre(plantilla.inicio, plantilla.fin);
  const finEsperado = sumarDias(datos.fecha_inicio_programa, duracion);
  if (datos.fecha_fin_programa !== finEsperado) {
    throw new FechasCohorteNoCoincidenCronogramaException(
      plantilla.nombre,
      duracion + 1,
      datos.fecha_inicio_programa,
      finEsperado,
    );
  }
}

/** Exige que el cambio de estado siga el ciclo de vida de la cohorte. */
export function validarTransicionCohorte(
  actual: EstadoCohorte,
  destino: EstadoCohorte,
): void {
  if (!esTransicionCohortePermitida(actual, destino)) {
    throw new TransicionCohorteInvalidaException(actual, destino);
  }
}
