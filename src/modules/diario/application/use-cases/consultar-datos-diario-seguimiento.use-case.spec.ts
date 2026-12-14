import type {
  DatosLeidosDiario,
  MetricasLeidasDiario,
} from '../../domain/repositories/datos-diario-seguimiento.repository';
import type { MetricaSemanalDiario } from '../../domain/results/metricas-semanales-diario';
import { DatosDiarioSeguimientoException } from '../exceptions/datos-diario-seguimiento.exception';
import { ConsultarDatosDiarioSeguimientoUseCase } from './consultar-datos-diario-seguimiento.use-case';

describe('ConsultarDatosDiarioSeguimientoUseCase (RF-51)', () => {
  const id = '3d60816b-945b-4f85-91d3-5bfa1656e111';
  const unidad = '3d60816b-945b-4f85-91d3-5bfa1656e222';
  const otraUnidad = '3d60816b-945b-4f85-91d3-5bfa1656e333';
  const seguim = { id: 'mod-seguim', codigo: 'SEGUIM' };
  const ahora = new Date('2026-12-06T15:00:00.000Z'); // 10:00 en Colombia

  const semana = (
    id_unidad_temporal: string,
    inicio: string,
    fin: string,
  ): MetricaSemanalDiario => ({
    id_unidad_temporal,
    fecha_inicio_efectiva: inicio,
    fecha_fin_efectiva: fin,
    dias_unidad: 7,
    frecuencia_uso_semanal: 3,
    porcentaje_cumplimiento_minimo: 100,
    porcentaje_cumplimiento_optimo: 42.9,
    marca_temporal_calculo: '2026-12-05T00:00:00.000Z',
  });

  const metricas = (
    cambios: Partial<MetricasLeidasDiario> = {},
  ): MetricasLeidasDiario => ({
    total_dias_activos: 8,
    racha_activa: 2,
    racha_maxima_historica: 4,
    marca_temporal_calculo: '2026-12-05T00:00:00.000Z',
    calculo_completo: true,
    metricas_vigentes: true,
    entradas_sin_reflejo_en_metricas: 0,
    semanales: [
      semana(otraUnidad, '2026-11-23', '2026-11-29'),
      semana(unidad, '2026-11-30', '2026-12-06'),
    ],
    ...cambios,
  });

  const leidos = (
    cambios: Partial<DatosLeidosDiario> = {},
  ): DatosLeidosDiario => ({
    periodo: {
      inicio_efectivo: '2026-11-30',
      fin_efectivo: '2026-12-06',
      ajustado: false,
    },
    entradas: [
      {
        id_entrada: 'e1',
        estado_emocional: 'NEUTRO',
        version_catalogo_estado: 1,
        nivel_deseo_consumo: null,
        deseo_no_seguro: true,
        fecha_hora_registro: '2026-12-01T13:00:00.000Z',
      },
    ],
    indice: [{ fecha: '2026-11-30', actividad: 0 }],
    metricas: metricas(),
    ...cambios,
  });

  const repo = {
    buscarModuloActivo: jest.fn(),
    verificarTitular: jest.fn(),
    leer: jest.fn(),
    auditarRechazo: jest.fn(),
  };
  const cronograma = { unidadesEfectivasUsuario: jest.fn() };
  const useCase = new ConsultarDatosDiarioSeguimientoUseCase(repo, cronograma);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers({ now: ahora, doNotFake: ['nextTick', 'setImmediate'] });
    repo.verificarTitular.mockResolvedValue('VIGENTE');
    repo.leer.mockResolvedValue(leidos());
    repo.auditarRechazo.mockResolvedValue(undefined);
    cronograma.unidadesEfectivasUsuario.mockResolvedValue({
      tiene_cronograma: true,
      finalizado: false,
      unidades: [
        {
          id_unidad_temporal: otraUnidad,
          fecha_inicio_efectiva: '2026-11-23',
          fecha_fin_efectiva: '2026-11-29',
        },
        {
          id_unidad_temporal: unidad,
          fecha_inicio_efectiva: '2026-11-30',
          fecha_fin_efectiva: '2026-12-06',
        },
      ],
    });
  });

  afterEach(() => jest.useRealTimers());

  async function codigoDe(promesa: Promise<unknown>) {
    const error = (await promesa.catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(DatosDiarioSeguimientoException);
    return (error as DatosDiarioSeguimientoException).codigo;
  }

  it('arma el contrato completo con la unidad vigente en Colombia', async () => {
    const respuesta = await useCase.execute(seguim, { id_usuario: id });

    expect(respuesta).toEqual({
      id_usuario: id,
      periodo: {
        inicio_efectivo: '2026-11-30',
        fin_efectivo: '2026-12-06',
        ajustado: false,
      },
      marca_temporal_exposicion: ahora.toISOString(),
      integridad: { modulo_origen: 'M-02', version: 'M02_DIARIO_v1.0' },
      categorias_retornadas: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      datos_estructurados: {
        datos_disponibles: true,
        total_entradas_retornadas: 1,
        entradas: leidos().entradas,
      },
      metricas_actividad: {
        estado: 'CALCULADAS',
        datos_disponibles: true,
        mensaje: null,
        metricas_vigentes: true,
        entradas_sin_reflejo_en_metricas: 0,
        marca_temporal_calculo: '2026-12-05T00:00:00.000Z',
        calculo_completo: true,
        total_dias_activos: 8,
        racha_activa: 2,
        racha_maxima_historica: 4,
        unidad_temporal_referencia: {
          id_unidad_temporal: unidad,
          fecha_inicio_efectiva: '2026-11-30',
          fecha_fin_efectiva: '2026-12-06',
          calculada: true,
          dias_unidad: 7,
          frecuencia_uso_semanal: 3,
          porcentaje_cumplimiento_minimo: 100,
          porcentaje_cumplimiento_optimo: 42.9,
          marca_temporal_calculo: '2026-12-05T00:00:00.000Z',
        },
        // Solo la unidad que se cruza con el periodo efectivo.
        metricas_semanales: [semana(unidad, '2026-11-30', '2026-12-06')],
        indice_actividad_binaria: [{ fecha: '2026-11-30', actividad: 0 }],
      },
    });
    expect(cronograma.unidadesEfectivasUsuario).toHaveBeenCalledWith(id, ahora);
    expect(repo.leer).toHaveBeenCalledWith({
      idUsuario: id,
      periodo: { inicio: null, fin: null },
      categorias: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      idEntrada: null,
      auditoria: {
        idModulo: 'mod-seguim',
        idUsuario: id,
        periodoSolicitado: { periodo_inicio: null, periodo_fin: null },
        categoriasSolicitadas: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
        marcaTemporalExposicion: ahora,
      },
    });
    expect(repo.auditarRechazo).not.toHaveBeenCalled();
  });

  it('usa la unidad pedida y la marca sin calcular si RF-50 aún no la procesó', async () => {
    repo.leer.mockResolvedValue(
      leidos({ metricas: metricas({ semanales: [] }) }),
    );
    const respuesta = await useCase.execute(seguim, {
      id_usuario: id,
      unidad_temporal_referencia: otraUnidad,
    });
    expect(respuesta.metricas_actividad?.unidad_temporal_referencia).toEqual({
      id_unidad_temporal: otraUnidad,
      fecha_inicio_efectiva: '2026-11-23',
      fecha_fin_efectiva: '2026-11-29',
      calculada: false,
      dias_unidad: null,
      frecuencia_uso_semanal: 0,
      porcentaje_cumplimiento_minimo: 0,
      porcentaje_cumplimiento_optimo: 0,
      marca_temporal_calculo: null,
    });
  });

  it('devuelve unidad null cuando ninguna unidad contiene la fecha actual', async () => {
    cronograma.unidadesEfectivasUsuario.mockResolvedValue({
      tiene_cronograma: false,
      finalizado: false,
      unidades: [],
    });
    const respuesta = await useCase.execute(seguim, { id_usuario: id });
    expect(respuesta.metricas_actividad?.unidad_temporal_referencia).toBeNull();
  });

  it('rechaza y audita una unidad que no es del usuario, sin leer el diario', async () => {
    const codigo = await codigoDe(
      useCase.execute(seguim, {
        id_usuario: id,
        unidad_temporal_referencia: '3d60816b-945b-4f85-91d3-5bfa1656e999',
      }),
    );
    expect(codigo).toBe('DIARIO_UNIDAD_TEMPORAL_INVALIDA');
    expect(repo.auditarRechazo).toHaveBeenCalledWith(
      expect.objectContaining({ idUsuario: id }),
      'DENEGADA',
      'DIARIO_UNIDAD_TEMPORAL_INVALIDA',
    );
    expect(repo.leer).not.toHaveBeenCalled();
  });

  it('con solo datos estructurados no consulta el cronograma ni devuelve métricas', async () => {
    repo.leer.mockResolvedValue(leidos({ indice: null, metricas: null }));
    const respuesta = await useCase.execute(seguim, {
      id_usuario: id,
      categorias_solicitadas: ['DATOS_ESTRUCTURADOS'],
    });
    expect(respuesta.categorias_retornadas).toEqual(['DATOS_ESTRUCTURADOS']);
    expect(respuesta).not.toHaveProperty('metricas_actividad');
    expect(cronograma.unidadesEfectivasUsuario).not.toHaveBeenCalled();
  });

  it('con solo métricas no devuelve datos estructurados', async () => {
    repo.leer.mockResolvedValue(leidos({ entradas: null }));
    const respuesta = await useCase.execute(seguim, {
      id_usuario: id,
      categorias_solicitadas: ['METRICAS_ACTIVIDAD'],
    });
    expect(respuesta).not.toHaveProperty('datos_estructurados');
    expect(respuesta.metricas_actividad?.estado).toBe('CALCULADAS');
  });

  it('sin entradas responde 200 con conjunto vacío y datos_disponibles en false', async () => {
    repo.leer.mockResolvedValue(leidos({ entradas: [] }));
    const respuesta = await useCase.execute(seguim, { id_usuario: id });
    expect(respuesta.datos_estructurados).toEqual({
      datos_disponibles: false,
      total_entradas_retornadas: 0,
      entradas: [],
    });
  });

  it('indica el estado inicial cuando RF-50 nunca calculó', async () => {
    repo.leer.mockResolvedValue(
      leidos({
        metricas: metricas({
          total_dias_activos: 0,
          racha_activa: 0,
          racha_maxima_historica: 0,
          marca_temporal_calculo: null,
          calculo_completo: false,
          metricas_vigentes: false,
          entradas_sin_reflejo_en_metricas: 1,
          semanales: [],
        }),
      }),
    );
    const respuesta = await useCase.execute(seguim, { id_usuario: id });
    expect(respuesta.metricas_actividad).toMatchObject({
      estado: 'SIN_CALCULO_PREVIO',
      datos_disponibles: false,
      mensaje: expect.stringContaining('aún no se han calculado') as string,
      total_dias_activos: 0,
      metricas_vigentes: false,
      entradas_sin_reflejo_en_metricas: 1,
    });
  });

  it('marca las métricas como no disponibles y conserva entradas e índice', async () => {
    repo.leer.mockResolvedValue(leidos({ metricas: 'NO_DISPONIBLES' }));
    const respuesta = await useCase.execute(seguim, { id_usuario: id });
    expect(respuesta.datos_estructurados?.total_entradas_retornadas).toBe(1);
    expect(respuesta.metricas_actividad).toEqual({
      estado: 'NO_DISPONIBLES',
      datos_disponibles: false,
      mensaje:
        'Las métricas de actividad del diario no están disponibles temporalmente. Los datos estructurados por entrada están disponibles.',
      metricas_vigentes: false,
      entradas_sin_reflejo_en_metricas: null,
      marca_temporal_calculo: null,
      calculo_completo: null,
      total_dias_activos: null,
      racha_activa: null,
      racha_maxima_historica: null,
      unidad_temporal_referencia: null,
      metricas_semanales: [],
      indice_actividad_binaria: [{ fecha: '2026-11-30', actividad: 0 }],
    });
  });

  it('informa el periodo ajustado tal como lo calcula el repositorio', async () => {
    repo.leer.mockResolvedValue(
      leidos({
        periodo: {
          inicio_efectivo: '2026-11-27',
          fin_efectivo: '2026-11-28',
          ajustado: true,
        },
      }),
    );
    const respuesta = await useCase.execute(seguim, {
      id_usuario: id,
      periodo_inicio: '2026-11-01',
      periodo_fin: '2026-11-28',
    });
    expect(respuesta.periodo).toEqual({
      inicio_efectivo: '2026-11-27',
      fin_efectivo: '2026-11-28',
      ajustado: true,
    });
    // Solo la semana del 23 al 29 se cruza con el periodo efectivo.
    expect(respuesta.metricas_actividad?.metricas_semanales).toEqual([
      semana(otraUnidad, '2026-11-23', '2026-11-29'),
    ]);
  });

  it.each([
    [{ id: 'mod-chat', codigo: 'CHAT' }, 'MODULO_NO_AUTORIZADO'],
    [{ id: null, codigo: 'SEGUIM' }, 'MODULO_NO_AUTORIZADO'],
  ])('deniega y audita el módulo %j', async (modulo, esperado) => {
    expect(await codigoDe(useCase.execute(modulo, { id_usuario: id }))).toBe(
      esperado,
    );
    expect(repo.auditarRechazo).toHaveBeenCalledWith(
      expect.objectContaining({ idModulo: modulo.id, idUsuario: id }),
      'DENEGADA',
      'MODULO_NO_AUTORIZADO',
    );
    expect(repo.verificarTitular).not.toHaveBeenCalled();
  });

  it('valida el módulo antes que la solicitud', async () => {
    expect(
      await codigoDe(
        useCase.execute({ id: 'x', codigo: 'CHAT' }, { id_usuario: 'malo' }),
      ),
    ).toBe('MODULO_NO_AUTORIZADO');
  });

  it.each([
    [{ id_usuario: 'malo' }, 'DIARIO_CONSULTA_INVALIDA'],
    [
      {
        id_usuario: id,
        periodo_inicio: '2026-12-02',
        periodo_fin: '2026-12-01',
      },
      'DIARIO_PERIODO_INVALIDO',
    ],
  ])(
    'rechaza y audita la solicitud %j sin tocar datos',
    async (entrada, esperado) => {
      expect(await codigoDe(useCase.execute(seguim, entrada))).toBe(esperado);
      expect(repo.auditarRechazo).toHaveBeenCalledWith(
        expect.any(Object),
        'DENEGADA',
        esperado,
      );
      expect(repo.verificarTitular).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['NO_ENCONTRADO', 'DIARIO_USUARIO_NO_ENCONTRADO'],
    ['CONSENTIMIENTO_NO_VIGENTE', 'DIARIO_CONSENTIMIENTO_NO_VIGENTE'],
  ])('titular %s → %s, auditado y sin leer', async (estado, esperado) => {
    repo.verificarTitular.mockResolvedValue(estado);
    expect(await codigoDe(useCase.execute(seguim, { id_usuario: id }))).toBe(
      esperado,
    );
    expect(repo.auditarRechazo).toHaveBeenCalledWith(
      expect.objectContaining({ idUsuario: id }),
      'DENEGADA',
      esperado,
    );
    expect(cronograma.unidadesEfectivasUsuario).not.toHaveBeenCalled();
    expect(repo.leer).not.toHaveBeenCalled();
  });

  it('deniega si el consentimiento se revocó durante la lectura', async () => {
    repo.leer.mockResolvedValue(null);
    expect(await codigoDe(useCase.execute(seguim, { id_usuario: id }))).toBe(
      'DIARIO_CONSENTIMIENTO_NO_VIGENTE',
    );
  });

  it.each([
    ['la verificación del titular', () => repo.verificarTitular],
    ['el cronograma', () => cronograma.unidadesEfectivasUsuario],
    ['la lectura', () => repo.leer],
  ])(
    'un fallo en %s responde no disponible, con causa y auditado',
    async (_caso, mock) => {
      const causa = new Error('db caída');
      mock().mockRejectedValue(causa);
      const error = (await useCase
        .execute(seguim, { id_usuario: id })
        .catch((e: unknown) => e)) as DatosDiarioSeguimientoException;
      expect(error.codigo).toBe('DIARIO_SEGUIMIENTO_NO_DISPONIBLE');
      expect(error.cause).toBe(causa);
      expect(repo.auditarRechazo).toHaveBeenCalledWith(
        expect.objectContaining({ idUsuario: id }),
        'FALLIDA',
        'DIARIO_SEGUIMIENTO_NO_DISPONIBLE',
      );
    },
  );
});
