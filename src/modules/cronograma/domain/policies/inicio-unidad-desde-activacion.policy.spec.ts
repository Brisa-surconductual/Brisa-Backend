import { EstadoCronograma } from '../enums/estado-cronograma.enum';
import {
  diaDeActivacion,
  exigirInicioDesdeActivacion,
} from './inicio-unidad-desde-activacion.policy';

const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const inactivo = {
  estado: EstadoCronograma.INACTIVO,
  fecha_activacion: dia('2030-01-07'),
};

describe('Inicio de la unidad desde la activación del cronograma', () => {
  it('rechaza el día anterior y nombra las dos fechas', () => {
    expect(() =>
      exigirInicioDesdeActivacion(inactivo, dia('2030-01-06')),
    ).toThrow(
      expect.objectContaining({
        codigo: 'UNIDAD_ANTES_DE_ACTIVACION',
        tipo: 'NO_PROCESABLE',
        message:
          'La unidad no puede empezar el 2030-01-06: el cronograma se activa el 2030-01-07. Elige esa fecha o una posterior.',
      }),
    );
  });

  it.each(['2030-01-07', '2030-01-08'])('admite el %s', (inicio) => {
    expect(() =>
      exigirInicioDesdeActivacion(inactivo, dia(inicio)),
    ).not.toThrow();
  });

  it('ya activo usa el día de Colombia del instante real', () => {
    // 8 p. m. del 7 en Colombia: en UTC ya es 8.
    expect(
      diaDeActivacion({
        estado: EstadoCronograma.ACTIVO,
        fecha_activacion: new Date('2030-01-08T01:00:00.000Z'),
      }),
    ).toBe('2030-01-07');
  });

  it('sin fecha de activación no limita', () => {
    expect(() =>
      exigirInicioDesdeActivacion(
        { ...inactivo, fecha_activacion: null },
        dia('2000-01-01'),
      ),
    ).not.toThrow();
  });
});
