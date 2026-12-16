import { LogrosEvaluador, type ContextoLogros } from './logros.evaluador';

const sinDatos: ContextoLogros = {
  momento: 'CIERRE',
  sinParticipacion: false,
  racha_activa: null,
  frecuencia_unidad: null,
  linea_base: null,
  adherencia_sesiones: null,
  dias_con_entrada: null,
  puntaje: null,
  umbral_puntaje: 75,
  episodios_unidad: null,
  episodios_anterior: null,
};

const cumpleTodo: ContextoLogros = {
  ...sinDatos,
  racha_activa: 8,
  frecuencia_unidad: 2,
  linea_base: 5,
  adherencia_sesiones: 90,
  dias_con_entrada: 4,
  puntaje: 80,
  episodios_unidad: 1,
  episodios_anterior: 3,
};

const codigos = (contexto: ContextoLogros) =>
  LogrosEvaluador(contexto).map((l) => l.codigo_logro);

describe('RF-72 LogrosEvaluador', () => {
  it('al cierre evalúa los seis logros del catálogo', () => {
    expect(codigos(cumpleTodo)).toEqual([
      'LOG-01',
      'LOG-02',
      'LOG-03',
      'LOG-04',
      'LOG-05',
      'LOG-06',
    ]);
  });

  it('por evento solo evalúa LOG-01 y LOG-04', () => {
    expect(codigos({ ...cumpleTodo, momento: 'EVENTO' })).toEqual([
      'LOG-01',
      'LOG-04',
    ]);
  });

  it('devuelve el indicador y el valor que cumplió cada condición', () => {
    expect(LogrosEvaluador(cumpleTodo)).toEqual([
      { codigo_logro: 'LOG-01', indicador_base: 'RACHA', valor_alcanzado: 8 },
      {
        codigo_logro: 'LOG-02',
        indicador_base: 'FRECUENCIA_CONSUMO',
        valor_alcanzado: 2,
      },
      {
        codigo_logro: 'LOG-03',
        indicador_base: 'ADHERENCIA_SESIONES',
        valor_alcanzado: 90,
      },
      {
        codigo_logro: 'LOG-04',
        indicador_base: 'USO_DIARIO',
        valor_alcanzado: 4,
      },
      {
        codigo_logro: 'LOG-05',
        indicador_base: 'PUNTAJE_PROGRESO',
        valor_alcanzado: 80,
      },
      {
        codigo_logro: 'LOG-06',
        indicador_base: 'EPISODIOS_CRAVING',
        valor_alcanzado: 1,
      },
    ]);
  });

  it('omite los logros sin datos suficientes, sin error', () => {
    expect(codigos(sinDatos)).toEqual([]);
  });

  describe('límites de cada condición', () => {
    it('LOG-01: racha ≥ 7', () => {
      expect(codigos({ ...sinDatos, racha_activa: 6 })).toEqual([]);
      expect(codigos({ ...sinDatos, racha_activa: 7 })).toEqual(['LOG-01']);
    });

    it('LOG-02: frecuencia estrictamente menor que la línea base', () => {
      const c = { ...sinDatos, linea_base: 5 };
      expect(codigos({ ...c, frecuencia_unidad: 5 })).toEqual([]);
      expect(codigos({ ...c, frecuencia_unidad: 4.9 })).toEqual(['LOG-02']);
      expect(codigos({ ...c, frecuencia_unidad: 0 })).toEqual(['LOG-02']);
    });

    it('LOG-02: sin línea base no se evalúa', () => {
      expect(
        codigos({ ...sinDatos, frecuencia_unidad: 0, linea_base: null }),
      ).toEqual([]);
    });

    it('LOG-03: adherencia a sesiones ≥ 80 %', () => {
      expect(codigos({ ...sinDatos, adherencia_sesiones: 79.9 })).toEqual([]);
      expect(codigos({ ...sinDatos, adherencia_sesiones: 80 })).toEqual([
        'LOG-03',
      ]);
    });

    it('LOG-04: al menos 3 días con entrada', () => {
      expect(codigos({ ...sinDatos, dias_con_entrada: 2 })).toEqual([]);
      expect(codigos({ ...sinDatos, dias_con_entrada: 3 })).toEqual(['LOG-04']);
    });

    it('LOG-05: puntaje ≥ umbral de entrada a CONSOLIDADO configurado', () => {
      expect(codigos({ ...sinDatos, puntaje: 74.9 })).toEqual([]);
      expect(codigos({ ...sinDatos, puntaje: 75 })).toEqual(['LOG-05']);
      expect(codigos({ ...sinDatos, puntaje: 80, umbral_puntaje: 90 })).toEqual(
        [],
      );
    });

    it('LOG-06: menos episodios que la unidad anterior, que tuvo al menos 1', () => {
      const c = { ...sinDatos, episodios_anterior: 2 };
      expect(codigos({ ...c, episodios_unidad: 2 })).toEqual([]);
      expect(codigos({ ...c, episodios_unidad: 1 })).toEqual(['LOG-06']);
      expect(codigos({ ...c, episodios_unidad: 0 })).toEqual(['LOG-06']);
      expect(
        codigos({ ...sinDatos, episodios_anterior: 0, episodios_unidad: 0 }),
      ).toEqual([]);
    });
  });

  describe('unidad sin participación', () => {
    it('no otorga ningún logro al cierre aunque se cumplan las condiciones', () => {
      // 0 episodios < 3 de la unidad anterior se cumpliría sin participar.
      expect(
        codigos({
          ...sinDatos,
          sinParticipacion: true,
          episodios_unidad: 0,
          episodios_anterior: 3,
          racha_activa: 10,
        }),
      ).toEqual([]);
    });
  });
});
