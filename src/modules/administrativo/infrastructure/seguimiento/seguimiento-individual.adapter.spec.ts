/* eslint-disable @typescript-eslint/unbound-method -- aserciones sobre mocks de jest */
import {
  ConsultaSeguimientoParticipantesPort,
  type AlertaSeguimiento,
  type ResumenParticipanteSeguimiento,
} from '../../../seguimiento/application/ports/consulta-seguimiento-participantes.port';
import { SeguimientoIndividualAdapter } from './seguimiento-individual.adapter';

const ID_ALERTA = '3f0c1d52-8a4e-4c1b-9a53-0c7f6f1d2e10';

const alerta = (extra: Partial<AlertaSeguimiento> = {}): AlertaSeguimiento => ({
  id_alerta: ID_ALERTA,
  tipo_alerta: 'INACTIVIDAD',
  fuente_rf: 'RF-68',
  fecha_alerta: '2026-12-04T05:15:00.000Z',
  estado_senal: 'ACTIVA',
  ...extra,
});

const resumen = (
  extra: Partial<ResumenParticipanteSeguimiento> = {},
): ResumenParticipanteSeguimiento => ({
  codigo_participante: 'P-0042',
  adherencia: 71.9,
  nivel: 'AVANZADO',
  sin_participacion: false,
  tendencia: 'REDUCCION',
  dias: 9,
  unidades_cerradas: 1,
  fecha: new Date('2026-12-06T05:15:41.000Z'),
  alertas: [alerta()],
  alertas_cerradas: [],
  estados: {},
  ...extra,
});

describe('SeguimientoIndividualAdapter (RF-77)', () => {
  let consulta: jest.Mocked<ConsultaSeguimientoParticipantesPort>;
  let adaptador: SeguimientoIndividualAdapter;

  beforeEach(() => {
    consulta = {
      resumen: jest.fn(),
      alertas: jest.fn(),
      alerta: jest.fn(),
      alertasActivasLote: jest.fn(),
      historial: jest.fn(),
      indicadoresLote: jest.fn(),
    };
    adaptador = new SeguimientoIndividualAdapter(consulta);
  });

  describe('obtenerPerfilSeguimiento', () => {
    it('entrega la forma del contrato con la adherencia como fracción 0–1', async () => {
      consulta.resumen.mockResolvedValue(resumen());

      const perfil = await adaptador.obtenerPerfilSeguimiento('P-0042');

      expect(perfil).toEqual({
        codigo_participante: 'P-0042',
        indicadores_adherencia: {
          tasa_adherencia: 0.719,
          dias_con_registro: 9,
        },
        indicadores_progreso: {
          nivel_progreso: 'AVANZADO',
          unidades_completadas: 1,
        },
        tendencia_consumo: 'REDUCCION',
        alertas_activas: [
          {
            id_alerta: ID_ALERTA,
            tipo_alerta: 'INACTIVIDAD',
            fuente_alerta: 'RF-68',
            fecha_generacion: '2026-12-04T05:15:00.000Z',
            estado_resolucion: 'ACTIVA',
          },
        ],
        fecha_actualizacion: '2026-12-06T05:15:41.000Z',
        estados_indicadores: {
          tasa_adherencia: null,
          dias_con_registro: null,
          tendencia_consumo: null,
          nivel_progreso: null,
        },
      });
    });

    it('devuelve null si M-05 no tiene datos del participante', async () => {
      consulta.resumen.mockResolvedValue(null);
      await expect(
        adaptador.obtenerPerfilSeguimiento('P-0042'),
      ).resolves.toBeNull();
    });

    it('traduce CONSOLIDADO a COMPLETADO', async () => {
      consulta.resumen.mockResolvedValue(resumen({ nivel: 'CONSOLIDADO' }));
      const perfil = await adaptador.obtenerPerfilSeguimiento('P-0042');
      expect(perfil?.indicadores_progreso.nivel_progreso).toBe('COMPLETADO');
    });

    it('entrega nivel y adherencia null sin inventar valores', async () => {
      consulta.resumen.mockResolvedValue(
        resumen({ nivel: null, adherencia: null, dias: null }),
      );
      const perfil = await adaptador.obtenerPerfilSeguimiento('P-0042');
      expect(perfil?.indicadores_progreso.nivel_progreso).toBeNull();
      expect(perfil?.indicadores_adherencia).toEqual({
        tasa_adherencia: null,
        dias_con_registro: null,
      });
    });

    it('marca la tendencia como NO_CALCULADA si M-05 no la calculó', async () => {
      consulta.resumen.mockResolvedValue(resumen({ tendencia: null }));
      const perfil = await adaptador.obtenerPerfilSeguimiento('P-0042');
      expect(perfil?.tendencia_consumo).toBe('NO_CALCULADA');
    });

    it('trata una alerta sin estado de señal como PENDIENTE', async () => {
      consulta.resumen.mockResolvedValue(
        resumen({ alertas: [alerta({ estado_senal: null })] }),
      );
      const perfil = await adaptador.obtenerPerfilSeguimiento('P-0042');
      expect(perfil?.alertas_activas[0].estado_resolucion).toBe('PENDIENTE');
    });

    it('expone el estado de cada indicador (RF-56) con su fecha', async () => {
      consulta.resumen.mockResolvedValue(
        resumen({
          estados: {
            ADHERENCIA_GLOBAL: {
              estado: 'ACTUALIZADO',
              fecha_ultimo_calculo: '2026-12-06T05:15:41.000Z',
            },
          },
        }),
      );
      const perfil = await adaptador.obtenerPerfilSeguimiento('P-0042');
      expect(perfil?.estados_indicadores?.tasa_adherencia).toEqual({
        estado: 'ACTUALIZADO',
        fecha_ultimo_calculo: '2026-12-06T05:15:41.000Z',
      });
      expect(perfil?.estados_indicadores?.nivel_progreso).toBeNull();
    });

    it('no expone identidad ni identificadores internos', async () => {
      consulta.resumen.mockResolvedValue(resumen());
      const perfil = await adaptador.obtenerPerfilSeguimiento('P-0042');
      expect(JSON.stringify(perfil)).not.toMatch(/id_usuario|correo|nombre"/);
    });
  });

  describe('obtenerAlertasParticipante', () => {
    it('pagina con el total y proyecta cada alerta', async () => {
      consulta.alertas.mockResolvedValue({
        total: 1,
        alertas: [
          alerta({
            tipo_alerta: 'CRAVING_ELEVADO',
            fuente_rf: 'RF-63',
            estado_senal: 'RESUELTA',
          }),
        ],
      });

      const lista = await adaptador.obtenerAlertasParticipante('P-0042', 0, 20);

      expect(consulta.alertas).toHaveBeenCalledWith('P-0042', 0, 20);
      expect(lista).toEqual({
        codigo_participante: 'P-0042',
        total: 1,
        items: [
          {
            id_alerta: ID_ALERTA,
            tipo_alerta: 'CRAVING_ELEVADO',
            fuente_alerta: 'RF-63',
            fecha_generacion: '2026-12-04T05:15:00.000Z',
            estado_resolucion: 'RESUELTA',
          },
        ],
      });
    });

    it('conserva el total con items vacíos en una página fuera de rango', async () => {
      consulta.alertas.mockResolvedValue({ total: 2, alertas: [] });
      await expect(
        adaptador.obtenerAlertasParticipante('P-0042', 40, 20),
      ).resolves.toEqual({
        codigo_participante: 'P-0042',
        total: 2,
        items: [],
      });
    });

    it('devuelve null si el participante no tiene alertas', async () => {
      consulta.alertas.mockResolvedValue(null);
      await expect(
        adaptador.obtenerAlertasParticipante('P-0042', 0, 20),
      ).resolves.toBeNull();
    });
  });

  describe('buscarAlerta', () => {
    it('devuelve la alerta con el participante al que M-05 la atribuye', async () => {
      consulta.alerta.mockResolvedValue({
        ...alerta(),
        codigo_participante: 'P-0042',
      });
      const resultado = await adaptador.buscarAlerta(ID_ALERTA);
      expect(resultado).toMatchObject({
        codigo_participante: 'P-0042',
        alerta: { id_alerta: ID_ALERTA, fuente_alerta: 'RF-68' },
      });
    });

    it('devuelve null para una alerta inexistente', async () => {
      consulta.alerta.mockResolvedValue(null);
      await expect(adaptador.buscarAlerta(ID_ALERTA)).resolves.toBeNull();
    });

    it('devuelve null sin consultar si el id no es un UUID', async () => {
      await expect(adaptador.buscarAlerta('no-es-uuid')).resolves.toBeNull();
      expect(consulta.alerta).not.toHaveBeenCalled();
    });
  });

  describe('obtenerAlertasActivasLote', () => {
    it('hace una sola consulta y entrega cada alerta con su participante', async () => {
      consulta.alertasActivasLote.mockResolvedValue([
        { ...alerta(), codigo_participante: 'P-0001' },
        { ...alerta({ estado_senal: null }), codigo_participante: 'P-0002' },
      ]);

      const filas = await adaptador.obtenerAlertasActivasLote([
        'P-0001',
        'P-0002',
        'P-0003',
      ]);

      expect(consulta.alertasActivasLote).toHaveBeenCalledTimes(1);
      expect(filas.map((f) => f.codigo_participante)).toEqual([
        'P-0001',
        'P-0002',
      ]);
      expect(filas[1].estado_resolucion).toBe('PENDIENTE');
    });

    it('devuelve [] si nadie tiene alertas abiertas', async () => {
      consulta.alertasActivasLote.mockResolvedValue([]);
      await expect(
        adaptador.obtenerAlertasActivasLote(['P-0001']),
      ).resolves.toEqual([]);
    });
  });

  describe('obtenerHistorialCuantitativo', () => {
    it('proyecta cada unidad con fechas, adherencia 0–1 y craving sin transformar', async () => {
      consulta.historial.mockResolvedValue([
        {
          orden_unidad: 1,
          nombre_unidad: 'Semana 1',
          inicio: '2026-11-16',
          fin: '2026-11-22',
          nivel: 'CONSOLIDADO',
          sin_participacion: false,
          adherencia: 80.5,
          craving: 2.75,
          alertas: [alerta({ estado_senal: 'RESUELTA' })],
        },
      ]);

      const historial = await adaptador.obtenerHistorialCuantitativo('P-0042');

      expect(historial).toEqual({
        codigo_participante: 'P-0042',
        unidades: [
          {
            orden_unidad_temporal: 1,
            nombre_unidad: 'Semana 1',
            fecha_inicio_unidad: '2026-11-16',
            fecha_fin_unidad: '2026-11-22',
            nivel_progreso: 'COMPLETADO',
            tasa_adherencia: 0.805,
            craving_promedio: 2.75,
            alertas: [{ id_alerta: ID_ALERTA, estado_resolucion: 'RESUELTA' }],
          },
        ],
      });
    });

    it('conserva los null de una unidad sin clasificar', async () => {
      consulta.historial.mockResolvedValue([
        {
          orden_unidad: 2,
          nombre_unidad: 'Semana 2',
          inicio: '2026-11-23',
          fin: '2026-11-29',
          nivel: null,
          sin_participacion: true,
          adherencia: null,
          craving: null,
          alertas: [],
        },
      ]);
      const historial = await adaptador.obtenerHistorialCuantitativo('P-0042');
      expect(historial?.unidades[0]).toMatchObject({
        nivel_progreso: null,
        tasa_adherencia: null,
        craving_promedio: null,
        alertas: [],
      });
    });

    it('devuelve null si no hay unidades', async () => {
      consulta.historial.mockResolvedValue([]);
      await expect(
        adaptador.obtenerHistorialCuantitativo('P-0042'),
      ).resolves.toBeNull();
    });
  });

  describe('obtenerIndicadoresLote', () => {
    it('hace una sola consulta y proyecta nivel, adherencia 0–1 y alertas', async () => {
      consulta.indicadoresLote.mockResolvedValue([
        resumen({
          nivel: 'CONSOLIDADO',
          alertas_cerradas: [alerta({ estado_senal: 'RESUELTA' })],
        }),
        resumen({
          codigo_participante: 'P-0043',
          nivel: null,
          adherencia: null,
          alertas: [],
        }),
      ]);

      const filas = await adaptador.obtenerIndicadoresLote([
        'P-0042',
        'P-0043',
        'P-9999',
      ]);

      expect(consulta.indicadoresLote).toHaveBeenCalledTimes(1);
      expect(filas).toHaveLength(2);
      expect(filas[0]).toMatchObject({
        codigo_participante: 'P-0042',
        nivel_progreso: 'COMPLETADO',
        tasa_adherencia: 0.719,
        alertas_activas: [
          {
            id_alerta: ID_ALERTA,
            tipo_alerta: 'INACTIVIDAD',
            estado_resolucion: 'ACTIVA',
          },
        ],
        alertas_cerradas: [
          { id_alerta: ID_ALERTA, estado_resolucion: 'RESUELTA' },
        ],
      });
      expect(filas[1]).toMatchObject({
        nivel_progreso: null,
        tasa_adherencia: null,
        alertas_activas: [],
      });
    });

    it('devuelve [] si ninguno tiene datos', async () => {
      consulta.indicadoresLote.mockResolvedValue([]);
      await expect(
        adaptador.obtenerIndicadoresLote(['P-0042']),
      ).resolves.toEqual([]);
    });
  });

  it('propaga el fallo de M-05 sin envolverlo (M-08 lo traduce a 503)', async () => {
    const fallo = new Error('M-05 caído');
    consulta.resumen.mockRejectedValue(fallo);
    await expect(adaptador.obtenerPerfilSeguimiento('P-0042')).rejects.toBe(
      fallo,
    );
  });
});
