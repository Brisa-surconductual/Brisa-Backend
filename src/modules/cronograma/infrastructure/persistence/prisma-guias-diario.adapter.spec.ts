import type { UbicacionTemporalUsuarioDtoResponse } from '../../application/dto/cronograma/ubicacion-temporal-usuario.dto-response';
import { CronogramaSinUnidadesTemporalesException } from '../../domain/exeption/cronograma/cronograma-sin-unidades-temporales.exeption';
import { FechaInicioUsuarioNoRegistradaException } from '../../domain/exeption/cronograma/fecha-inicio-usuario-no-registrada.exception';
import { PrismaGuiasDiarioAdapter } from './prisma-guias-diario.adapter';

describe('PrismaGuiasDiarioAdapter (RF-41)', () => {
  const idUsuario = '00000000-0000-4000-8000-000000000001';
  const idCronograma = '00000000-0000-4000-8000-0000000000c1';
  const idUnidad = '00000000-0000-4000-8000-0000000000a4';
  const fecha = new Date('2026-12-05T15:00:00.000Z');
  const ubicacion = (
    cambios: Partial<UbicacionTemporalUsuarioDtoResponse> = {},
  ): UbicacionTemporalUsuarioDtoResponse => ({
    id_usuario: idUsuario,
    id_cronograma_usuario: '00000000-0000-4000-8000-0000000000b1',
    id_cronograma: idCronograma,
    id_unidad_temporal: idUnidad,
    nombre_unidad: 'Semana 4',
    orden_unidad: 4,
    fecha_calculo: fecha,
    tiempo_efectivo_transcurrido_segundos: 0,
    cronograma_finalizado: false,
    mensaje: null,
    ...cambios,
  });

  const execute = jest.fn<
    Promise<UbicacionTemporalUsuarioDtoResponse>,
    [string, Date]
  >();
  const queryRaw = jest.fn<
    Promise<unknown[]>,
    [TemplateStringsArray, ...unknown[]]
  >();
  const adapter = new PrismaGuiasDiarioAdapter(
    { $queryRaw: queryRaw } as never,
    { execute } as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    execute.mockResolvedValue(ubicacion());
    queryRaw.mockResolvedValue([]);
  });

  it('devuelve los recursos de texto con destino Diario de la unidad actual, en orden', async () => {
    queryRaw.mockResolvedValue([
      { id_recurso: 'r1', texto: '¿Qué te disparó el deseo hoy?' },
      { id_recurso: 'r2', texto: 'Tus razones para dejarlo' },
    ]);

    const resultado = await adapter.guiasUnidadActual(idUsuario, fecha);

    expect(resultado).toEqual({
      idUnidadTemporal: idUnidad,
      nombreUnidad: 'Semana 4',
      guias: [
        { idRecurso: 'r1', texto: '¿Qué te disparó el deseo hoy?' },
        { idRecurso: 'r2', texto: 'Tus razones para dejarlo' },
      ],
    });
    expect(execute).toHaveBeenCalledWith(idUsuario, fecha);

    // $queryRaw como plantilla etiquetada: (strings, ...valores).
    const [strings, ...valores] = queryRaw.mock.calls[0];
    const sql = strings.join('?');
    expect(sql).toContain("recurso.tipo_recurso = 'TEXTO'");
    expect(sql).toContain("modulo.codigo_modulo = 'DIARIO'");
    expect(sql).toContain('modulo.activo');
    expect(sql).toContain(
      'ORDER BY contenido.orden_contenido NULLS LAST, recurso.orden_bloque',
    );
    expect(sql).not.toMatch(/LIMIT/i);
    expect(valores).toEqual([idCronograma, idUnidad]);
  });

  it('devuelve la unidad con guías vacías si no hay recursos para el Diario', async () => {
    await expect(adapter.guiasUnidadActual(idUsuario, fecha)).resolves.toEqual({
      idUnidadTemporal: idUnidad,
      nombreUnidad: 'Semana 4',
      guias: [],
    });
  });

  it.each([
    ['sin unidad temporal', ubicacion({ id_unidad_temporal: null })],
    [
      'con el cronograma finalizado',
      ubicacion({ cronograma_finalizado: true }),
    ],
  ])('devuelve null %s', async (_caso, valor) => {
    execute.mockResolvedValue(valor);

    await expect(
      adapter.guiasUnidadActual(idUsuario, fecha),
    ).resolves.toBeNull();
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it.each([
    ['sin fecha de inicio', new FechaInicioUsuarioNoRegistradaException()],
    ['sin unidades', new CronogramaSinUnidadesTemporalesException()],
  ])('devuelve null si el cronograma está %s', async (_caso, error) => {
    execute.mockRejectedValue(error);

    await expect(
      adapter.guiasUnidadActual(idUsuario, fecha),
    ).resolves.toBeNull();
  });

  it('propaga otros errores para que el Diario decida', async () => {
    const error = new Error('fallo de base');
    queryRaw.mockRejectedValue(error);

    await expect(adapter.guiasUnidadActual(idUsuario, fecha)).rejects.toBe(
      error,
    );
  });
});
