import { UnidadTemporal } from '../entities/unidad-temporal.entity';
import { unidadTemporalEnEjecucionException } from '../exeption/unidades-temporales/unidad-temporal-en-ejecucion.expetion';
import { unidadTemporalFinalizadaException } from '../exeption/unidades-temporales/unidad-temporal-finalizada.expetion';
import { unidadTemporalUsadaPorUsuariosException } from '../exeption/unidades-temporales/unidad-temporal-usada-por-usuarios.expetion';
import { exigirUnidadEditable } from './edicion-unidad-temporal.policy';

describe('RF-20: edición de la unidad por día de Colombia', () => {
  const unidad = (usada = false) => new UnidadTemporal(
    'unidad', 'cronograma', 'Semana 1', 1,
    new Date('2026-12-21'), new Date('2026-12-27'), usada,
    new Date('2026-12-01'), new Date('2026-12-01'),
  );

  it('admite cambios hasta el comienzo local de la unidad', () => {
    expect(() => exigirUnidadEditable(unidad(), new Date('2026-12-21T04:59:59Z'))).not.toThrow();
    expect(() => exigirUnidadEditable(unidad(), new Date('2026-12-21T05:00:00Z'))).toThrow(unidadTemporalEnEjecucionException);
  });

  it('protege el último día completo y luego la considera finalizada', () => {
    expect(() => exigirUnidadEditable(unidad(), new Date('2026-12-28T04:59:59Z'))).toThrow(unidadTemporalEnEjecucionException);
    expect(() => exigirUnidadEditable(unidad(), new Date('2026-12-28T05:00:00Z'))).toThrow(unidadTemporalFinalizadaException);
  });

  it('protege una unidad usada incluso antes de la fecha de plantilla', () => {
    expect(() => exigirUnidadEditable(unidad(true), new Date('2026-12-19T00:00:00Z'))).toThrow(unidadTemporalUsadaPorUsuariosException);
  });
});
