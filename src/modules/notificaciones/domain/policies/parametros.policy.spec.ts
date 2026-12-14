import type { FranjaHoraria } from '../parametros.types';
import { PARAMETROS_POR_DEFECTO, validarParametro } from './parametros.policy';

const codigoDe = (tipo: string, valor: unknown) => {
  try {
    validarParametro(tipo as never, valor);
    return 'ACEPTADO';
  } catch (error) {
    return (error as { codigo: string }).codigo;
  }
};

const franjas = (
  cambios: Partial<Record<FranjaHoraria['segmento'], object>> = {},
) =>
  PARAMETROS_POR_DEFECTO.FRANJAS_HORARIAS.map((franja) => ({
    ...franja,
    ...cambios[franja.segmento],
  }));

describe('Valores iniciales (RF-87, RF-88, RF-89)', () => {
  it('son 2 y 3 al día, 3 horas y las tres franjas', () => {
    expect(PARAMETROS_POR_DEFECTO.LIMITE_DIARIO).toEqual({
      dias_habiles: 2,
      fines_semana: 3,
    });
    expect(PARAMETROS_POR_DEFECTO.INTERVALO_MINIMO).toEqual({ horas: 3 });
    expect(
      PARAMETROS_POR_DEFECTO.FRANJAS_HORARIAS.map((f) => [
        f.segmento,
        f.hora_inicio,
        f.hora_fin,
      ]),
    ).toEqual([
      ['MANANA', '07:00', '11:59'],
      ['TARDE', '12:00', '17:59'],
      ['NOCHE', '18:00', '21:59'],
    ]);
  });
});

describe('Límite diario (RF-87)', () => {
  it.each([
    [1, 1],
    [2, 3],
  ])('acepta %i y %i', (dias_habiles, fines_semana) => {
    expect(
      validarParametro('LIMITE_DIARIO', { dias_habiles, fines_semana }),
    ).toEqual({ dias_habiles, fines_semana });
  });

  it.each([
    { dias_habiles: 3, fines_semana: 3 },
    { dias_habiles: 2, fines_semana: 4 },
    { dias_habiles: 0, fines_semana: 1 },
    { dias_habiles: 1.5, fines_semana: 1 },
    { dias_habiles: '2', fines_semana: 1 },
    { dias_habiles: 2 },
    { dias_habiles: 2, fines_semana: 3, id_usuario: 'x' },
    null,
  ])('rechaza %j', (valor) => {
    expect(codigoDe('LIMITE_DIARIO', valor)).toBe('VALOR_PARAMETRO_INVALIDO');
  });
});

describe('Intervalo mínimo (RF-88)', () => {
  it.each([3, 12])('acepta %i horas', (horas) => {
    expect(validarParametro('INTERVALO_MINIMO', { horas })).toEqual({ horas });
  });

  it.each([2, 13, 3.5, '4', undefined])('rechaza %j horas', (horas) => {
    expect(codigoDe('INTERVALO_MINIMO', { horas })).toBe(
      'VALOR_PARAMETRO_INVALIDO',
    );
  });
});

describe('Franjas horarias (RF-89)', () => {
  it('acepta las iniciales en cualquier orden y las devuelve ordenadas', () => {
    expect(validarParametro('FRANJAS_HORARIAS', franjas().reverse())).toEqual(
      PARAMETROS_POR_DEFECTO.FRANJAS_HORARIAS,
    );
  });

  it.each([
    ['solo dos franjas', franjas().slice(1)],
    ['un segmento repetido', franjas({ TARDE: { segmento: 'MANANA' } })],
    ['una clave de más', franjas({ TARDE: { id_usuario: 'x' } })],
    [
      'un encendido que no es sí o no',
      franjas({ TARDE: { habilitada_dias_habiles: 'si' } }),
    ],
    ['algo que no es una lista', {}],
  ])('rechaza %s', (_caso, valor) => {
    expect(codigoDe('FRANJAS_HORARIAS', valor)).toBe(
      'VALOR_PARAMETRO_INVALIDO',
    );
  });

  it.each(['7:00', '24:00', '07:60', ''])('rechaza la hora "%s"', (hora) => {
    expect(
      codigoDe('FRANJAS_HORARIAS', franjas({ MANANA: { hora_inicio: hora } })),
    ).toBe('FORMATO_HORA_INVALIDO');
  });

  it('el inicio debe ser anterior al fin y el mensaje nombra la franja', () => {
    const valor = franjas({ NOCHE: { hora_inicio: '22:00' } });

    expect(() => validarParametro('FRANJAS_HORARIAS', valor)).toThrow(
      'La hora de inicio de la franja debe ser anterior a su hora de fin. Verifique la configuración de la franja NOCHE.',
    );
    expect(codigoDe('FRANJAS_HORARIAS', valor)).toBe('HORARIO_FRANJA_INVALIDO');
  });

  it('11:59 y 12:00 no se cruzan; 12:00 y 12:00 sí', () => {
    expect(codigoDe('FRANJAS_HORARIAS', franjas())).toBe('ACEPTADO');
    expect(
      codigoDe('FRANJAS_HORARIAS', franjas({ MANANA: { hora_fin: '12:00' } })),
    ).toBe('FRANJAS_SOLAPADAS');
  });

  it.each(['habilitada_dias_habiles', 'habilitada_fines_semana'])(
    'exige al menos una franja con %s',
    (campo) => {
      const apagada = { [campo]: false };
      expect(
        codigoDe(
          'FRANJAS_HORARIAS',
          franjas({ MANANA: apagada, TARDE: apagada, NOCHE: apagada }),
        ),
      ).toBe('SIN_FRANJA_HABILITADA');
    },
  );
});
