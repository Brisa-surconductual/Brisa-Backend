import { UnidadTemporal } from '../entities/unidad-temporal.entity';
import { unidadTemporalEnEjecucionException } from '../exeption/unidades-temporales/unidad-temporal-en-ejecucion.expetion';
import { unidadTemporalFinalizadaException } from '../exeption/unidades-temporales/unidad-temporal-finalizada.expetion';
import { unidadTemporalUsadaPorUsuariosException } from '../exeption/unidades-temporales/unidad-temporal-usada-por-usuarios.expetion';

const diaColombia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** RF-20: la fecha de fin pertenece íntegramente a la unidad. */
export function exigirUnidadEditable(unidad: UnidadTemporal, ahora: Date): void {
  if (unidad.utilizada_por_usuario) {
    throw new unidadTemporalUsadaPorUsuariosException();
  }
  const hoy = diaColombia.format(ahora);
  const inicio = unidad.fecha_inicio.toISOString().slice(0, 10);
  const fin = unidad.fecha_fin.toISOString().slice(0, 10);
  if (hoy > fin) throw new unidadTemporalFinalizadaException();
  if (hoy >= inicio) throw new unidadTemporalEnEjecucionException();
}
