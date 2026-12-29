import type { PrismaService } from '../../../../../prisma/prisma.service';
import { FaseNarrativa } from '../../domain/enums/fase-narrativa.enum';
import {
  CapituloConDependenciasException,
  CapituloNoEncontradoException,
  OrdenDuplicadoException,
} from '../../domain/exceptions/estructura-narrativa.exceptions';
import { GamificacionNoDisponibleException } from '../../domain/repositories/gamificacion-no-disponible.exception';
import { PrismaCapituloRepository } from './prisma-capitulo.repository';

const fila = {
  id_capitulo: 'a',
  id_fase: 'INICIO',
  orden_capitulo: 1,
  mapeo: [{ id_cronograma: 'c1' }],
};

describe('PrismaCapituloRepository (RF-105)', () => {
  const prisma = {
    capitulo: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    semana_vivida: { findMany: jest.fn() },
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  const repo = new PrismaCapituloRepository(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.semana_vivida.findMany.mockResolvedValue([]);
  });

  it('lee cada capítulo con quién lo completó y dónde está asignado', async () => {
    prisma.capitulo.findMany.mockResolvedValue([fila]);
    prisma.semana_vivida.findMany.mockResolvedValue([{ id_capitulo: 'a' }]);

    await expect(repo.listar()).resolves.toEqual([
      {
        idCapitulo: 'a',
        fase: 'INICIO',
        ordenCapitulo: 1,
        completado: true,
        idsCronograma: ['c1'],
      },
    ]);
  });

  it('devuelve null si no existe', async () => {
    prisma.capitulo.findUnique.mockResolvedValue(null);
    await expect(repo.buscar('a')).resolves.toBeNull();
  });

  it.each([
    ['P2002', OrdenDuplicadoException],
    ['P2025', CapituloNoEncontradoException],
    ['P2003', CapituloConDependenciasException],
    ['P1001', GamificacionNoDisponibleException],
  ])('traduce %s', async (code, error) => {
    prisma.capitulo.delete.mockRejectedValue({ code });
    await expect(repo.eliminar('a')).rejects.toBeInstanceOf(error);
  });

  it('un choque de orden al confirmar la transacción es 409', async () => {
    prisma.$transaction.mockRejectedValue({
      name: 'DriverAdapterError',
      cause: { originalCode: '23505' },
    });

    await expect(
      repo.reordenar(FaseNarrativa.INICIO, []),
    ).rejects.toBeInstanceOf(OrdenDuplicadoException);
  });

  it('reordena en una transacción con la restricción diferida', async () => {
    prisma.$transaction.mockImplementation(
      (tarea: (tx: typeof prisma) => Promise<unknown>) => tarea(prisma),
    );

    prisma.$queryRaw.mockResolvedValue([
      { id: 'a', fase: 1, orden: 2, etapa: null, unidad: null },
      { id: 'b', fase: 1, orden: 1, etapa: null, unidad: null },
    ]);
    await repo.reordenar(FaseNarrativa.INICIO, [
      { idCapitulo: 'b', ordenCapitulo: 1 },
      { idCapitulo: 'a', ordenCapitulo: 2 },
    ]);

    // Bloqueo de la estructura y restricción diferida.
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
    expect(prisma.capitulo.update.mock.calls).toMatchObject([
      [{ where: { id_capitulo: 'b' }, data: { orden_capitulo: 1 } }],
      [{ where: { id_capitulo: 'a' }, data: { orden_capitulo: 2 } }],
    ]);
  });
});
