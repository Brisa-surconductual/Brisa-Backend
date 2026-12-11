import type { TipoParametro } from '../parametros-seguimiento';
import {
  ValorParametroSeguimiento,
  tiposParametro,
} from './valor-parametro-seguimiento';

const progreso = [
  { nivel: 'INICIAL', min: 0, max: 25 },
  { nivel: 'EN_AVANCE', min: 25, max: 50 },
  { nivel: 'AVANZADO', min: 50, max: 75 },
  { nivel: 'CONSOLIDADO', min: 75, max: 100 },
];
const adherencia = {
  chat: 0.5,
  diario: 0.3,
  gamificacion: 0.1,
  notificaciones: 0.1,
};
const pesosProgreso = { consumo: 0.4, adherencia: 0.4, emocional: 0.2 };

function invalido(tipo: TipoParametro, valor: unknown) {
  expect(() => ValorParametroSeguimiento.crear(tipo, valor)).toThrow(
    expect.objectContaining({ codigo: 'VALOR_UMBRAL_INVALIDO' }),
  );
}

describe('Validación de parámetros RF-79', () => {
  it('define los 13 parámetros del catálogo', () =>
    expect(tiposParametro).toHaveLength(13));

  it.each([
    ['CRAVING_ELEVADO', 1, 4, false],
    ['INACTIVIDAD', 1, 60, true],
    ['AUSENCIA_RUPTURA_RACHA', 2, 7, true],
    ['NIVEL_CRAVING_SOS', 1, 5, false],
    ['UMBRAL_TENDENCIA', 1, 100, false],
    ['RANGO_FRECUENCIA_DIARIA', 1, 200, true],
    ['MINIMO_ENTRADAS_ANALISIS', 1, 100, true],
    ['HORAS_ABANDONO_SESION', 1, 168, true],
  ] as const)(
    '%s valida tipo y límites inclusivos',
    (tipo, min, max, entero) => {
      expect(ValorParametroSeguimiento.crear(tipo, min).valor).toBe(min);
      expect(ValorParametroSeguimiento.crear(tipo, max).valor).toBe(max);
      for (const valor of [
        min - 1,
        max + 1,
        String(min),
        Number.NaN,
        Number.POSITIVE_INFINITY,
        null,
      ]) {
        invalido(tipo, valor);
      }
      if (entero) invalido(tipo, min + 0.5);
      else
        expect(ValorParametroSeguimiento.crear(tipo, min + 0.5).valor).toBe(
          min + 0.5,
        );
    },
  );

  it('acepta intervalos contiguos y devuelve una copia independiente', () => {
    const resultado = ValorParametroSeguimiento.crear(
      'CLASIFICACION_PROGRESO',
      progreso,
    );
    expect(resultado.valor).toEqual(progreso);
    expect(resultado.valor).not.toBe(progreso);
    expect((resultado.valor as typeof progreso)[0]).not.toBe(progreso[0]);
  });

  it.each([
    [progreso.slice(1)],
    [[{ ...progreso[0], min: 1 }, ...progreso.slice(1)]],
    [[progreso[0], { ...progreso[1], min: 26 }, ...progreso.slice(2)]],
    [[progreso[0], { ...progreso[1], min: 24 }, ...progreso.slice(2)]],
    [[...progreso.slice(0, 3), { ...progreso[3], max: 99 }]],
    [[...progreso.slice(0, 3), { ...progreso[3], nivel: 'COMPLETADO' }]],
    [[progreso[0], { ...progreso[1], max: 25 }, ...progreso.slice(2)]],
  ])('rechaza una clasificación incoherente', (valor) => {
    invalido('CLASIFICACION_PROGRESO', valor);
  });

  it('valida los componentes y la suma exacta de los pesos', () => {
    expect(
      ValorParametroSeguimiento.crear('PESOS_ADHERENCIA', adherencia).valor,
    ).toEqual(adherencia);
    expect(
      ValorParametroSeguimiento.crear('PESOS_PROGRESO', pesosProgreso).valor,
    ).toEqual(pesosProgreso);
    const enDecimales = { consumo: 0.28, adherencia: 0.29, emocional: 0.43 };
    expect(
      ValorParametroSeguimiento.crear('PESOS_PROGRESO', enDecimales).valor,
    ).toEqual(enDecimales);
    invalido('PESOS_ADHERENCIA', { ...adherencia, chat: 0.4 });
    invalido('PESOS_ADHERENCIA', { ...adherencia, chat: 0.49999999999999994 });
    invalido('PESOS_ADHERENCIA', { ...adherencia, chat: '0.5' });
    invalido('PESOS_PROGRESO', { consumo: 0.5, adherencia: 0.5, emocional: 0 });
    invalido('PESOS_PROGRESO', { consumo: 0.5, adherencia: 0.5 });
    invalido('PESOS_PROGRESO', { ...pesosProgreso, otro: 0.1 });
  });

  it('permite puntajes emocionales de 0 a 100 por código válido', () => {
    const puntajes = { NEUTRO: 0, ESTADO_NUEVO: 100 };
    expect(
      ValorParametroSeguimiento.crear('PUNTAJE_EMOCIONAL', puntajes).valor,
    ).toEqual(puntajes);
    for (const valor of [
      {},
      { neutro: 60 },
      { NEUTRO: -1 },
      { NEUTRO: 101 },
      { NEUTRO: '60' },
    ]) {
      invalido('PUNTAJE_EMOCIONAL', valor);
    }
  });

  it.each(['OPTIMO', 'MINIMO'])('acepta la referencia %s', (valor) => {
    expect(
      ValorParametroSeguimiento.crear('REFERENCIA_CUMPLIMIENTO_DIARIO', valor)
        .valor,
    ).toBe(valor);
  });

  it('rechaza referencias ajenas al catálogo', () =>
    invalido('REFERENCIA_CUMPLIMIENTO_DIARIO', 'PROMEDIO'));
});
