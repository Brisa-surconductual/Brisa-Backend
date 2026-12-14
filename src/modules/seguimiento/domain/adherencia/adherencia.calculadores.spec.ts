import {
  AdherenciaGlobalCalculador,
  AdherenciaSesionesCalculador,
  PESOS_ADHERENCIA_POR_DEFECTO,
  UsoDiarioCalculador,
  type ComponentesAdherencia,
  type ValorComponente,
} from './adherencia.calculadores';

const noDisponible: ValorComponente = {
  valor: null,
  causa: 'FUENTE_NO_DISPONIBLE',
};
const componentes: ComponentesAdherencia = {
  chat: { valor: 75 },
  diario: { valor: 66.7 },
  gamificacion: noDisponible,
  notificaciones: noDisponible,
};

describe('Adherencia de sesiones RF-65', () => {
  it.each([
    [3, 2, 66.7, false],
    [1, 0, 0, false],
    [1, 2, 100, true],
    [1, -1, 0, true],
  ])(
    'normaliza %i programadas y %i completadas',
    (programadas, completadas, valor, advertencia) => {
      expect(
        AdherenciaSesionesCalculador(programadas, completadas),
      ).toMatchObject({
        completadas: Math.max(completadas, 0),
        componente: { valor },
        advertencia_inconsistencia: advertencia,
      });
    },
  );
  it('distingue la falta de programación de un cero medido', () => {
    expect(AdherenciaSesionesCalculador(0, 0).componente).toEqual({
      valor: null,
      causa: 'SIN_SESIONES_PROGRAMADAS',
    });
  });
});

describe('Uso de Diario RF-66', () => {
  const semanal = {
    id_unidad_temporal: 'unidad',
    frecuencia_uso_semanal: 3,
    porcentaje_cumplimiento_minimo: 100,
    porcentaje_cumplimiento_optimo: 42.9,
    marca_temporal_calculo: '2026-12-06T05:15:41.000Z',
  };
  it('usa las dos referencias publicadas por RF-50', () => {
    expect(UsoDiarioCalculador(semanal, 'OPTIMO')).toMatchObject({
      componente: { valor: 42.9 },
      frecuencia_uso: 3,
      marca_temporal_fuente: semanal.marca_temporal_calculo,
    });
    expect(UsoDiarioCalculador(semanal, 'MINIMO').componente).toEqual({
      valor: 100,
    });
  });
  it('devuelve un cero válido cuando falta la fila semanal', () => {
    expect(UsoDiarioCalculador(undefined, 'OPTIMO')).toMatchObject({
      componente: { valor: 0 },
      frecuencia_uso: 0,
      marca_temporal_fuente: null,
    });
  });
});

describe('Adherencia global RF-67', () => {
  it('reescalona los componentes calculados y reproduce el ejemplo SSD', () => {
    const resultado = AdherenciaGlobalCalculador(
      componentes,
      PESOS_ADHERENCIA_POR_DEFECTO,
    );
    expect(resultado).toMatchObject({
      indice_adherencia_global: 71.9,
      pesos_efectivos: { chat: 0.625, diario: 0.375 },
      pesosNormalizados: false,
    });
    expect(Object.keys(resultado.pesos_efectivos)).toEqual(['chat', 'diario']);
    expect(resultado.observacion_calculo).toContain('gamificacion');
  });
  it('excluye solo fuentes no calculadas e incluye ceros válidos', () => {
    const conCero = {
      ...componentes,
      chat: { valor: 0 },
      diario: noDisponible,
    };
    expect(
      AdherenciaGlobalCalculador(conCero, PESOS_ADHERENCIA_POR_DEFECTO),
    ).toMatchObject({
      indice_adherencia_global: 0,
      pesos_efectivos: { chat: 1 },
    });
  });
  it('exige por lo menos uno de chat o diario', () => {
    const secundarias = {
      chat: noDisponible,
      diario: noDisponible,
      gamificacion: { valor: 100 },
      notificaciones: { valor: 40 },
    };
    expect(
      AdherenciaGlobalCalculador(secundarias, PESOS_ADHERENCIA_POR_DEFECTO),
    ).toMatchObject({
      indice_adherencia_global: null,
      causa: 'INDICADORES_FUENTE_NO_DISPONIBLES',
      pesos_efectivos: {},
    });
  });
  it('normaliza pesos que no suman uno y conserva la configuración original', () => {
    const configurados = Object.freeze({
      chat: 5,
      diario: 3,
      gamificacion: 1,
      notificaciones: 1,
    });
    expect(AdherenciaGlobalCalculador(componentes, configurados)).toMatchObject(
      {
        indice_adherencia_global: 71.9,
        pesosNormalizados: true,
        pesos_efectivos: { chat: 0.625, diario: 0.375 },
      },
    );
    expect(configurados).toEqual({
      chat: 5,
      diario: 3,
      gamificacion: 1,
      notificaciones: 1,
    });
    expect(() =>
      AdherenciaGlobalCalculador(componentes, { ...configurados, chat: 0 }),
    ).toThrow(RangeError);
  });
});
