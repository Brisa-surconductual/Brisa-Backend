import { rechazoHttp } from '../../../../../test/support/excepciones-http';
import { PrismaService } from '../../../../../prisma/prisma.service';
import { PrismaContenidoCronogramaRepository } from './primsa-contenido-cronograma.repository';
import { ContenidoCronograma } from '../../domain/entities/contenido-cronograma.entity';
describe('Bloqueo transaccional de programación de cronogramas activos', () => {
  const tx = {
    $queryRaw: jest.fn(),
    contenidos_cronograma: {
      findUnique: jest.fn().mockResolvedValue({ id_unidad_temporal: 'unidad' }),
      create: jest.fn(),
      deleteMany: jest.fn(),
      update: jest.fn(),
    },
  };
  const repository = new PrismaContenidoCronogramaRepository({
    $transaction: (callback: (client: typeof tx) => Promise<unknown>) =>
      callback(tx),
  } as unknown as PrismaService);
  beforeEach(() => {
    jest.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ estado: 'ACTIVO' }]);
  });
  it.each(['crear', 'actualizar', 'eliminar'] as const)(
    'rechaza %s sin escribir',
    async (action) => {
      const result =
        action === 'crear'
          ? repository.crearConReordenamiento(
              ContenidoCronograma.crear(
                'contenido',
                'unidad',
                1,
                new Date(),
                new Date(),
              ),
              [],
            )
          : action === 'actualizar'
            ? repository.actualizarDisponibilidad(
                'asociacion',
                new Date(),
                new Date(),
              )
            : repository.eliminar('asociacion');
      await expect(rechazoHttp(result)).rejects.toMatchObject({ status: 409 });
      expect(tx.contenidos_cronograma.create).not.toHaveBeenCalled();
      expect(tx.contenidos_cronograma.update).not.toHaveBeenCalled();
      expect(tx.contenidos_cronograma.deleteMany).not.toHaveBeenCalled();
    },
  );
});

describe('Conteo agregado de asociaciones por unidad temporal', () => {
  const contenidos_cronograma = {
    groupBy: jest.fn(),
    count: jest.fn(),
    findMany: jest.fn(),
  };
  const repository = new PrismaContenidoCronogramaRepository({
    contenidos_cronograma,
  } as unknown as PrismaService);

  beforeEach(() => jest.resetAllMocks());

  it('CP-05 usa un único groupBy filtrado por las unidades pedidas', async () => {
    contenidos_cronograma.groupBy.mockResolvedValue([
      { id_unidad_temporal: 'u-1', _count: { _all: 3 } },
      { id_unidad_temporal: 'u-2', _count: { _all: 1 } },
    ]);

    const conteo = await repository.contarPorUnidadesTemporales([
      'u-1',
      'u-2',
      'u-3',
    ]);

    expect(contenidos_cronograma.groupBy).toHaveBeenCalledTimes(1);
    expect(contenidos_cronograma.groupBy).toHaveBeenCalledWith({
      by: ['id_unidad_temporal'],
      where: { id_unidad_temporal: { in: ['u-1', 'u-2', 'u-3'] } },
      _count: { _all: true },
    });
    expect(contenidos_cronograma.count).not.toHaveBeenCalled();
    expect(contenidos_cronograma.findMany).not.toHaveBeenCalled();
    expect([...conteo]).toEqual([
      ['u-1', 3],
      ['u-2', 1],
    ]);
  });

  it('CP-01 sin identificadores no consulta la base', async () => {
    await expect(repository.contarPorUnidadesTemporales([])).resolves.toEqual(
      new Map(),
    );
    expect(contenidos_cronograma.groupBy).not.toHaveBeenCalled();
  });

  it('CP-06 propaga el error de persistencia', async () => {
    const fallo = new Error('timeout');
    contenidos_cronograma.groupBy.mockRejectedValue(fallo);

    await expect(repository.contarPorUnidadesTemporales(['u-1'])).rejects.toBe(
      fallo,
    );
  });
});
