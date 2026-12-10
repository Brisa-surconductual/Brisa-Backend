import { rechazoHttp } from '../../../../../../test/support/excepciones-http';
import { ContenidoCronograma } from '../../../domain/entities/contenido-cronograma.entity';
import { AsociarContenidoUnidadTemporalUseCase } from './asociar-contenido-unidad-temporal.use-case';
import { ReordenarContenidoTemporalService } from '../../service/reordenar-contenido-temporal.service';
import { UnidadTemporalRepository } from '../../../domain/repositories/unidad-temporal.repository';
import { ContenidoCronogramaRepository } from '../../../domain/repositories/contenido-cronograma.repository';
import { ContenidoRepository } from '../../../domain/repositories/contenido.repository';
describe('Asociación de contenidos a una unidad temporal', () => {
  const crear = jest.fn();
  const obtenerPorIdContenido = jest.fn();
  const obtenerHermanos = jest.fn();
  const caso = new AsociarContenidoUnidadTemporalUseCase(
    {
      obtenerPorIdUnidadTemporal: jest.fn().mockResolvedValue({
        id_cronograma: 'cronograma-a',
        fecha_inicio: new Date('2026-10-20T00:00:00Z'),
        fecha_fin: new Date('2026-10-23T00:00:00Z'),
      }),
    } as unknown as UnidadTemporalRepository,
    {
      obtenerPorIdContenidoEnCronograma: obtenerPorIdContenido,
      obtnerPorIdUnidadTemporal: obtenerHermanos,
      crearConReordenamiento: crear,
    } as unknown as ContenidoCronogramaRepository,
    new ReordenarContenidoTemporalService(),
    {
      buscarPorId: jest.fn().mockResolvedValue({ id_contenido: 'contenido' }),
    } as unknown as ContenidoRepository,
  );
  const dto = {
    idContenido: 'contenido',
    idUnidadTemporal: 'unidad',
    fechaInicioDisponibilidad: new Date('2026-10-21T13:00:00Z'),
    fechaFinDisponibilidad: new Date('2026-10-22T23:00:00Z'),
  };
  beforeEach(() => {
    crear.mockClear();
    obtenerPorIdContenido.mockResolvedValue(null);
    obtenerHermanos.mockResolvedValue([]);
  });
  it('usa las fechas de la unidad e ignora las enviadas', async () => {
    await expect(caso.execute(dto)).resolves.toMatchObject({
      mensaje: expect.stringContaining('correctamente') as string,
    });
    expect(crear).toHaveBeenCalledTimes(1);
    expect(crear).toHaveBeenCalledWith(
      expect.objectContaining({
        id_contenido: 'contenido',
        id_unidad_temporal: 'unidad',
        orden_contenido: 1,
        fecha_inicio_disponibilidad: new Date('2026-10-20T00:00:00Z'),
        fecha_fin_disponibilidad: new Date('2026-10-24T00:00:00Z'),
      }),
      [],
    );
  });
  it('admite varios contenidos en la unidad: el nuevo va al final', async () => {
    obtenerHermanos.mockResolvedValue([
      ContenidoCronograma.crear(
        'otro',
        'unidad',
        1,
        new Date('2026-10-20T00:00:00Z'),
        new Date('2026-10-24T00:00:00Z'),
      ),
    ]);
    await caso.execute({ idContenido: 'contenido', idUnidadTemporal: 'unidad' });
    expect(crear).toHaveBeenCalledWith(
      expect.objectContaining({ orden_contenido: 2 }),
      [expect.objectContaining({ orden_contenido: 1 })],
    );
  });
  it('conserva el rechazo de contenido ya asociado', async () => {
    obtenerPorIdContenido.mockResolvedValue({
      id_contenido_cronograma: 'existente',
    });
    await expect(rechazoHttp(caso.execute(dto))).rejects.toMatchObject({
      status: 409,
    });
    expect(crear).not.toHaveBeenCalled();
  });
  it('reutiliza un contenido de otro cronograma y rechaza el mismo cronograma con 409', async () => {
    // Programado en cronograma-b (otro) y, en el segundo caso, en otra unidad de cronograma-a.
    const programadoEn = new Set(['cronograma-b']);
    obtenerPorIdContenido.mockImplementation(
      (_id: string, cronograma: string) =>
        Promise.resolve(
          programadoEn.has(cronograma)
            ? { id_contenido_cronograma: 'x' }
            : null,
        ),
    );

    await expect(caso.execute(dto)).resolves.toBeDefined();
    expect(crear).toHaveBeenCalledTimes(1);

    crear.mockClear();
    programadoEn.add('cronograma-a');
    await expect(rechazoHttp(caso.execute(dto))).rejects.toMatchObject({
      status: 409,
      message:
        'Un contenido no puede estar asociado a más de una unidad temporal dentro del mismo cronograma.',
    });
    expect(crear).not.toHaveBeenCalled();
  });
  it('consulta la unicidad dentro del cronograma de la unidad (un contenido puede estar en varios cronogramas)', async () => {
    await caso.execute(dto);
    expect(obtenerPorIdContenido).toHaveBeenCalledWith(
      'contenido',
      'cronograma-a',
    );
  });
});
