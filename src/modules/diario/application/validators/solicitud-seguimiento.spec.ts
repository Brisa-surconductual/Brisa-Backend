import { validarSolicitudSeguimiento } from './solicitud-seguimiento';

describe('validarSolicitudSeguimiento (RF-51)', () => {
  const id = '3d60816b-945b-4f85-91d3-5bfa1656e111';
  const unidad = '3d60816b-945b-4f85-91d3-5bfa1656e222';

  it('aplica los valores por defecto del RF', () => {
    expect(validarSolicitudSeguimiento({ id_usuario: id }).consulta).toEqual({
      id_usuario: id,
      periodo_inicio: null,
      periodo_fin: null,
      categorias: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      unidad_temporal_referencia: null,
      id_entrada: null,
    });
  });

  it('normaliza categorías: recorta, quita duplicados y usa el orden canónico', () => {
    const { consulta } = validarSolicitudSeguimiento({
      id_usuario: id,
      periodo_inicio: '2026-11-01',
      periodo_fin: '2026-11-01',
      categorias_solicitadas: [
        ' METRICAS_ACTIVIDAD',
        'DATOS_ESTRUCTURADOS',
        'METRICAS_ACTIVIDAD',
      ],
      unidad_temporal_referencia: unidad,
    });
    expect(consulta).toMatchObject({
      periodo_inicio: '2026-11-01',
      periodo_fin: '2026-11-01',
      categorias: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      unidad_temporal_referencia: unidad,
    });
  });

  it.each([
    ['usuario no UUID', { id_usuario: 'abc' }],
    ['usuario ausente', { id_usuario: undefined }],
    ['fecha inexistente', { id_usuario: id, periodo_inicio: '2026-02-30' }],
    ['fecha con hora', { id_usuario: id, periodo_fin: '2026-11-01T00:00' }],
    ['fecha repetida', { id_usuario: id, periodo_inicio: ['2026-11-01'] }],
    ['año cero', { id_usuario: id, periodo_inicio: '0000-01-01' }],
    [
      'categoría desconocida',
      { id_usuario: id, categorias_solicitadas: ['TEXTO'] },
    ],
    ['categorías vacías', { id_usuario: id, categorias_solicitadas: [] }],
    ['categoría vacía', { id_usuario: id, categorias_solicitadas: [''] }],
    ['categorías no lista', { id_usuario: id, categorias_solicitadas: 'X' }],
    ['unidad no UUID', { id_usuario: id, unidad_temporal_referencia: '1' }],
    [
      'parámetro desconocido',
      { id_usuario: id, parametros_no_reconocidos: ['x'] },
    ],
  ])('rechaza %s como consulta inválida', (_caso, entrada) => {
    expect(validarSolicitudSeguimiento(entrada).error).toBe(
      'DIARIO_CONSULTA_INVALIDA',
    );
  });

  it('distingue el rango invertido y conserva el resumen auditable', () => {
    expect(
      validarSolicitudSeguimiento({
        id_usuario: id,
        periodo_inicio: '2026-11-30',
        periodo_fin: '2026-11-29',
      }),
    ).toEqual({
      error: 'DIARIO_PERIODO_INVALIDO',
      resumen: {
        id_usuario: id,
        periodo: { periodo_inicio: '2026-11-30', periodo_fin: '2026-11-29' },
        categorias_solicitadas: ['DATOS_ESTRUCTURADOS', 'METRICAS_ACTIVIDAD'],
      },
    });
  });

  it('el resumen de una solicitud inválida no conserva valores mal formados', () => {
    expect(
      validarSolicitudSeguimiento({
        id_usuario: 'x',
        periodo_inicio: 'ayer',
        categorias_solicitadas: ['TEXTO'],
      }).resumen,
    ).toEqual({
      id_usuario: null,
      periodo: { periodo_inicio: null, periodo_fin: null },
      categorias_solicitadas: null,
    });
  });
});
