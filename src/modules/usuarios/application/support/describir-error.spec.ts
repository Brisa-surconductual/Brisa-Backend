import { ExcepcionInfraestructura } from '../../../../shared/domain/exceptions';
import { describirError } from './describir-error';

class AlmacenCaidoException extends ExcepcionInfraestructura {
  readonly tipo = 'NO_DISPONIBLE';

  constructor(cause: unknown) {
    super('dato sensible del mensaje', 'ALMACEN_CAIDO', cause);
  }
}

describe('describirError', () => {
  it('expone el código estable y el tipo de la causa, sin mensajes', () => {
    const causa = new TypeError('correo@example.invalid');

    expect(describirError(new AlmacenCaidoException(causa))).toEqual({
      error: 'AlmacenCaidoException',
      codigo: 'ALMACEN_CAIDO',
      causa: 'TypeError',
    });
  });

  it('desglosa cada fallo de un AggregateError', () => {
    const error = new AggregateError(
      [new AlmacenCaidoException(undefined), new Error('secreto')],
      'varios',
    );

    expect(describirError(error)).toEqual({
      error: 'AggregateError',
      fallos: [
        {
          error: 'AlmacenCaidoException',
          codigo: 'ALMACEN_CAIDO',
          causa: undefined,
        },
        { error: 'Error' },
      ],
    });
  });

  it('no inventa datos para algo que no es un Error', () => {
    expect(describirError('texto suelto')).toEqual({ error: 'desconocido' });
  });
});
