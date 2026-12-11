import { Cronograma } from '../entities/cronograma.entity';
import { EstadoCronograma } from '../enums/estado-cronograma.enum';
import { UnidadAntesDeActivacionException } from '../exeption/unidades-temporales/unidad-antes-de-activacion.exception';

const diaUtc = (fecha: Date) => fecha.toISOString().slice(0, 10);
const diaBogota = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Día de activación (`YYYY-MM-DD`), o null si no tiene. Mientras el cronograma
 * está INACTIVO es la fecha planeada, guardada a medianoche UTC; al activarlo
 * pasa a ser el instante real, que se lee en hora de Colombia.
 */
export function diaDeActivacion(
  cronograma: Pick<Cronograma, 'estado' | 'fecha_activacion'>,
): string | null {
  const { estado, fecha_activacion: fecha } = cronograma;
  if (!fecha) return null;
  return estado === EstadoCronograma.ACTIVO
    ? diaBogota.format(fecha)
    : diaUtc(fecha);
}

/** Una unidad no puede empezar antes del día de activación de su cronograma. */
export function exigirInicioDesdeActivacion(
  cronograma: Pick<Cronograma, 'estado' | 'fecha_activacion'>,
  fechaInicio: Date,
): void {
  const activacion = diaDeActivacion(cronograma);
  const inicio = diaUtc(fechaInicio);
  if (activacion !== null && inicio < activacion) {
    throw new UnidadAntesDeActivacionException(inicio, activacion);
  }
}
