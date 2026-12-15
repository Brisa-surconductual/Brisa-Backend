import { diaColombia } from '../consumo/frecuencia-consumo.calculador';
import {
  RachaCalculador,
  VERSION_RACHA,
  clasificar,
  type EntradaRacha,
} from './racha.calculador';

const base = (extra: Partial<EntradaRacha> = {}): EntradaRacha => ({
  fechaCalculo: '2026-12-10',
  inicioPrograma: '2026-12-01',
  reportes: [],
  diasConInteraccion: [],
  diasAusenciaRuptura: 2,
  maximoPrevio: 0,
  ...extra,
});
const cero = (...fechas: string[]) =>
  fechas.map((fecha) => ({ fecha, valor: 0 }));
const dias = (desde: number, hasta: number) =>
  Array.from(
    { length: hasta - desde + 1 },
    (_, i) => `2026-12-${String(desde + i).padStart(2, '0')}`,
  );

describe('RachaCalculador (RF-59 v2.3)', () => {
  it('declara la versión de la regla sembrada en la BD', () => {
    expect(VERSION_RACHA).toBe('RF-59_v2.3');
  });

  describe('clasificación del día', () => {
    it('reporte mayor que 0 es CONSUMO', () =>
      expect(clasificar(3, true)).toBe('CONSUMO'));
    it('reporte igual a 0 es SIN_VAPEO_REPORTADO', () =>
      expect(clasificar(0, false)).toBe('SIN_VAPEO_REPORTADO'));
    it('sin reporte y con interacción es INTERACCION_SIN_REPORTE', () =>
      expect(clasificar(undefined, true)).toBe('INTERACCION_SIN_REPORTE'));
    it('sin reporte ni interacción es AUSENCIA', () =>
      expect(clasificar(undefined, false)).toBe('AUSENCIA'));
  });

  it('cuenta desde el inicio del programa si nunca hubo consumo', () => {
    const r = RachaCalculador(
      base({
        reportes: cero(...dias(1, 5)),
        diasConInteraccion: dias(1, 9),
        fechaCalculo: '2026-12-10',
      }),
    );
    expect(r).toMatchObject({
      racha_activa: 5,
      estado_racha: 'ACTIVA',
      maximo_historico_racha: 5,
      fecha_ultimo_consumo: null,
      fecha_ultima_ruptura: null,
      causa_ultima_ruptura: null,
    });
  });

  it('SIN_VAPEO_REPORTADO suma 1 por día', () => {
    const r = RachaCalculador(
      base({
        reportes: cero('2026-12-01', '2026-12-02', '2026-12-03'),
        diasConInteraccion: dias(1, 9),
        fechaCalculo: '2026-12-04',
      }),
    );
    expect(r.racha_activa).toBe(3);
  });

  it('CONSUMO rompe la racha a 0 con causa CONSUMO y fija las fechas', () => {
    const r = RachaCalculador(
      base({
        reportes: [
          ...cero('2026-12-01', '2026-12-02'),
          { fecha: '2026-12-03', valor: 4 },
        ],
        fechaCalculo: '2026-12-04',
        diasConInteraccion: dias(1, 3),
      }),
    );
    expect(r).toMatchObject({
      racha_activa: 0,
      estado_racha: 'SIN_RACHA',
      maximo_historico_racha: 2,
      fecha_ultimo_consumo: '2026-12-03',
      fecha_ultima_ruptura: '2026-12-03',
      causa_ultima_ruptura: 'CONSUMO',
    });
  });

  it('la racha se cuenta desde el día siguiente al último consumo', () => {
    const r = RachaCalculador(
      base({
        reportes: [
          { fecha: '2026-12-03', valor: 2 },
          ...cero('2026-12-04', '2026-12-05'),
        ],
        diasConInteraccion: dias(1, 9),
        fechaCalculo: '2026-12-06',
      }),
    );
    expect(r.racha_activa).toBe(2);
    expect(r.fecha_ultimo_consumo).toBe('2026-12-03');
  });

  describe('INTERACCION_SIN_REPORTE', () => {
    it('pausa: no suma ni rompe, sin importar cuántos días seguidos', () => {
      const r = RachaCalculador(
        base({
          reportes: cero('2026-12-01', '2026-12-02'),
          diasConInteraccion: dias(1, 9),
          fechaCalculo: '2026-12-10',
        }),
      );
      expect(r.racha_activa).toBe(2);
      expect(r.estado_racha).toBe('ACTIVA');
      expect(r.senales).toEqual([]);
    });

    it('un reporte fuera de rango (ausente del mapa) cuenta como interacción', () => {
      const r = RachaCalculador(
        base({
          reportes: cero('2026-12-01'),
          diasConInteraccion: ['2026-12-01', '2026-12-02'],
          fechaCalculo: '2026-12-03',
        }),
      );
      expect(r.racha_activa).toBe(1);
      expect(r.dias_ausencia_en_racha).toBe(0);
      expect(r.senales).toEqual([]);
    });

    it('interrumpe la serie de ausencias', () => {
      const r = RachaCalculador(
        base({
          reportes: cero('2026-12-01', '2026-12-02'),
          diasConInteraccion: ['2026-12-01', '2026-12-02', '2026-12-04'],
          fechaCalculo: '2026-12-06',
        }),
      );
      // 03 ausencia (serie pasada, sin señal), 04 interacción, 05 ausencia (serie abierta: pausa+señal).
      expect(r.racha_activa).toBe(2);
      expect(r.estado_racha).toBe('EN_PAUSA');
      expect(r.dias_ausencia_en_racha).toBe(1);
      expect(r.senales.map((s) => s.fecha_dia_ausencia)).toEqual([
        '2026-12-05',
      ]);
    });
  });

  describe('AUSENCIA', () => {
    const conRacha = (extra: Partial<EntradaRacha>) =>
      base({
        reportes: cero('2026-12-01', '2026-12-02', '2026-12-03'),
        diasConInteraccion: dias(1, 3),
        ...extra,
      });

    it('el primer día pausa, conserva la racha y emite la señal', () => {
      const r = RachaCalculador(conRacha({ fechaCalculo: '2026-12-05' }));
      expect(r).toMatchObject({
        racha_activa: 3,
        estado_racha: 'EN_PAUSA',
        dias_ausencia_en_racha: 1,
        senales: [{ fecha_dia_ausencia: '2026-12-04', racha_en_pausa: 3 }],
      });
    });

    it('el segundo día consecutivo rompe con AUSENCIA_PROLONGADA', () => {
      const r = RachaCalculador(conRacha({ fechaCalculo: '2026-12-06' }));
      expect(r).toMatchObject({
        racha_activa: 0,
        estado_racha: 'SIN_RACHA',
        maximo_historico_racha: 3,
        fecha_ultima_ruptura: '2026-12-05',
        causa_ultima_ruptura: 'AUSENCIA_PROLONGADA',
        fecha_ultimo_consumo: null,
      });
      // La serie ya se rompió: avisar de una pausa que no existe sería obsoleto.
      expect(r.senales).toEqual([]);
    });

    it('el número de días es configurable', () => {
      const r4 = RachaCalculador(
        conRacha({ fechaCalculo: '2026-12-06', diasAusenciaRuptura: 3 }),
      );
      expect(r4).toMatchObject({
        racha_activa: 3,
        estado_racha: 'EN_PAUSA',
        dias_ausencia_en_racha: 2,
      });
      const r7 = RachaCalculador(
        conRacha({ fechaCalculo: '2026-12-07', diasAusenciaRuptura: 3 }),
      );
      expect(r7).toMatchObject({
        racha_activa: 0,
        fecha_ultima_ruptura: '2026-12-06',
        causa_ultima_ruptura: 'AUSENCIA_PROLONGADA',
      });
    });

    it('no emite señal si la racha es 0', () => {
      const r = RachaCalculador(
        base({
          diasConInteraccion: ['2026-12-01'],
          fechaCalculo: '2026-12-05',
        }),
      );
      expect(r.racha_activa).toBe(0);
      expect(r.senales).toEqual([]);
    });

    it('tras la ruptura, más ausencias no generan otra señal ni otra ruptura', () => {
      const r = RachaCalculador(conRacha({ fechaCalculo: '2026-12-10' }));
      expect(r.senales).toEqual([]);
      expect(r.fecha_ultima_ruptura).toBe('2026-12-05');
    });
  });

  describe('día en curso', () => {
    it('nunca es ausencia: sin reporte queda pendiente', () => {
      const r = RachaCalculador(
        base({
          reportes: cero('2026-12-01'),
          diasConInteraccion: ['2026-12-01'],
          fechaCalculo: '2026-12-02',
        }),
      );
      expect(r).toMatchObject({
        racha_activa: 1,
        estado_racha: 'ACTIVA',
        ultimo_dia_evaluado: '2026-12-01',
        senales: [],
      });
    });

    it('con reporte de cero cuenta de inmediato', () => {
      const r = RachaCalculador(
        base({
          reportes: cero('2026-12-01', '2026-12-02'),
          diasConInteraccion: ['2026-12-01'],
          fechaCalculo: '2026-12-02',
        }),
      );
      expect(r.racha_activa).toBe(2);
      expect(r.ultimo_dia_evaluado).toBe('2026-12-02');
    });

    it('con reporte de consumo rompe de inmediato', () => {
      const r = RachaCalculador(
        base({
          reportes: [...cero('2026-12-01'), { fecha: '2026-12-02', valor: 1 }],
          fechaCalculo: '2026-12-02',
        }),
      );
      expect(r).toMatchObject({
        racha_activa: 0,
        causa_ultima_ruptura: 'CONSUMO',
      });
    });

    it('usa el día de UTC-5, no el del servidor', () => {
      // 02:00 UTC del 2 de diciembre sigue siendo el 1 en Colombia.
      const hoy = diaColombia(new Date('2026-12-02T02:00:00Z'));
      const r = RachaCalculador(
        base({ fechaCalculo: hoy, reportes: [], diasConInteraccion: [] }),
      );
      expect(hoy).toBe('2026-12-01');
      expect(r.ultimo_dia_evaluado).toBeNull();
      expect(r.estado_racha).toBe('SIN_RACHA');
    });
  });

  describe('máximo histórico', () => {
    it('nunca baja tras una ruptura', () => {
      const r = RachaCalculador(
        base({
          reportes: [...cero('2026-12-01'), { fecha: '2026-12-02', valor: 5 }],
          diasConInteraccion: dias(1, 9),
          maximoPrevio: 9,
          fechaCalculo: '2026-12-04',
        }),
      );
      expect(r.racha_activa).toBe(0);
      expect(r.maximo_historico_racha).toBe(9);
    });

    it('solo sube cuando la racha lo supera', () => {
      const entrada = base({
        reportes: cero(...dias(1, 4)),
        diasConInteraccion: dias(1, 9),
        maximoPrevio: 4,
        fechaCalculo: '2026-12-05',
      });
      expect(RachaCalculador(entrada).maximo_historico_racha).toBe(4);
      const mas = RachaCalculador({
        ...entrada,
        reportes: cero(...dias(1, 5)),
        fechaCalculo: '2026-12-06',
      });
      expect(mas.maximo_historico_racha).toBe(5);
    });

    it('conserva un máximo anterior a un consumo aunque el pico esté en la historia', () => {
      const r = RachaCalculador(
        base({
          reportes: [
            ...cero(...dias(1, 6)),
            { fecha: '2026-12-07', valor: 2 },
            ...cero('2026-12-08'),
          ],
          diasConInteraccion: dias(1, 9),
          fechaCalculo: '2026-12-09',
        }),
      );
      expect(r.racha_activa).toBe(1);
      expect(r.maximo_historico_racha).toBe(6);
    });
  });

  describe('datos tardíos', () => {
    const sinInteraccion = base({
      reportes: cero('2026-12-01', '2026-12-02', '2026-12-03'),
      diasConInteraccion: dias(1, 3),
      fechaCalculo: '2026-12-06',
    });

    it('una interacción tardía reclasifica la ausencia y recalcula la racha', () => {
      const antes = RachaCalculador(sinInteraccion);
      expect(antes.causa_ultima_ruptura).toBe('AUSENCIA_PROLONGADA');
      const despues = RachaCalculador({
        ...sinInteraccion,
        diasConInteraccion: [...dias(1, 3), '2026-12-05'],
      });
      // 04 ausencia (pausa), 05 interacción corta la serie: sigue la racha de 3.
      expect(despues).toMatchObject({
        racha_activa: 3,
        causa_ultima_ruptura: null,
        dias_ausencia_en_racha: 0,
        estado_racha: 'ACTIVA',
      });
    });

    it('el calculador no retira señales: el repositorio nunca borra la ya emitida', () => {
      const abierta = { ...sinInteraccion, fechaCalculo: '2026-12-05' };
      expect(RachaCalculador(abierta).senales).toEqual([
        { fecha_dia_ausencia: '2026-12-04', racha_en_pausa: 3 },
      ]);
      // Con el dato tardío ya no hay señal que calcular; la emitida queda en la BD.
      const tardio = RachaCalculador({
        ...abierta,
        diasConInteraccion: [...dias(1, 3), '2026-12-04'],
      });
      expect(tardio.senales).toEqual([]);
      expect(tardio.racha_activa).toBe(3);
    });

    it('un reporte tardío de consumo en un día de ausencia también lo reclasifica', () => {
      const r = RachaCalculador({
        ...sinInteraccion,
        reportes: [
          ...sinInteraccion.reportes,
          { fecha: '2026-12-04', valor: 1 },
        ],
      });
      expect(r).toMatchObject({
        racha_activa: 0,
        causa_ultima_ruptura: 'CONSUMO',
        fecha_ultimo_consumo: '2026-12-04',
      });
    });
  });

  describe('señal RACHA_EN_PAUSA y datos históricos', () => {
    it('no emite señales de series pasadas al calcular por primera vez', () => {
      // 04 ausencia (señal), 05 interacción, 06 ausencia (señal), 07 interacción.
      const r = RachaCalculador(
        base({
          reportes: cero('2026-12-01', '2026-12-02', '2026-12-03'),
          diasConInteraccion: [...dias(1, 3), '2026-12-05', '2026-12-07'],
          fechaCalculo: '2026-12-08',
        }),
      );
      // Ambas series ya se cerraron con una interacción: ninguna pausa sigue vigente.
      expect(r.senales).toEqual([]);
      expect(r).toMatchObject({ racha_activa: 3, estado_racha: 'ACTIVA' });
    });

    it('con la serie aún abierta emite solo la señal de su primer día', () => {
      const r = RachaCalculador(
        base({
          reportes: cero('2026-12-01', '2026-12-02', '2026-12-03'),
          diasConInteraccion: [...dias(1, 3), '2026-12-05'],
          fechaCalculo: '2026-12-07',
          diasAusenciaRuptura: 3,
        }),
      );
      // 04 ausencia (señal, serie cerrada por 05), 06 ausencia (señal, abierta).
      expect(r.senales).toEqual([
        { fecha_dia_ausencia: '2026-12-06', racha_en_pausa: 3 },
      ]);
      expect(r.estado_racha).toBe('EN_PAUSA');
    });

    it('un día de interacción tras una pausa vuelve el estado a ACTIVA', () => {
      const r = RachaCalculador(
        base({
          reportes: cero('2026-12-01', '2026-12-02'),
          diasConInteraccion: ['2026-12-01', '2026-12-02', '2026-12-04'],
          fechaCalculo: '2026-12-05',
        }),
      );
      // 03 ausencia, 04 interacción: la racha conserva sus 2 días y no está pausada.
      expect(r).toMatchObject({ racha_activa: 2, estado_racha: 'ACTIVA' });
    });
  });

  it('es reproducible: mismos datos y misma fecha, mismo resultado', () => {
    const entrada = base({
      reportes: cero('2026-12-01', '2026-12-02'),
      diasConInteraccion: ['2026-12-01'],
      fechaCalculo: '2026-12-05',
    });
    expect(RachaCalculador(entrada)).toEqual(RachaCalculador(entrada));
  });

  it('no evalúa nada antes del inicio del programa ni reportes futuros', () => {
    const r = RachaCalculador(
      base({
        inicioPrograma: '2026-12-08',
        fechaCalculo: '2026-12-07',
        reportes: [{ fecha: '2026-12-09', valor: 3 }],
      }),
    );
    expect(r.ultimo_dia_evaluado).toBeNull();
    expect(r.fecha_ultimo_consumo).toBeNull();
  });
});
