import type { PrismaService } from '../../../../../prisma/prisma.service';
import { PrismaUnidadesConHistoriaAdapter } from './prisma-unidades-con-historia.adapter';

describe('PrismaUnidadesConHistoriaAdapter', () => {
  const prisma = {
    unidades_temporales: { findFirst: jest.fn() },
    cronogramas: { findMany: jest.fn() },
  };
  const adaptador = new PrismaUnidadesConHistoriaAdapter(
    prisma as unknown as PrismaService,
  );

  beforeEach(() => jest.resetAllMocks());

  it.each([
    [{ id_unidad_temporal: 'u' }, true],
    [null, false],
  ])('hay unidad con historia: %o → %s', async (fila, existe) => {
    prisma.unidades_temporales.findFirst.mockResolvedValue(fila);

    await expect(adaptador.existeUnidadConHistoria()).resolves.toBe(existe);
    expect(prisma.unidades_temporales.findFirst).toHaveBeenCalledWith({
      where: { tiene_historia: true },
      select: { id_unidad_temporal: true },
    });
  });

  it('devuelve solo los cronogramas activos de la lista', async () => {
    prisma.cronogramas.findMany.mockResolvedValue([{ id_cronograma: 'a' }]);

    await expect(adaptador.cronogramasActivos(['a', 'b'])).resolves.toEqual([
      'a',
    ]);
    expect(prisma.cronogramas.findMany).toHaveBeenCalledWith({
      where: { id_cronograma: { in: ['a', 'b'] }, estado: 'ACTIVO' },
      select: { id_cronograma: true },
    });
  });

  it('sin identificadores no consulta', async () => {
    await expect(adaptador.cronogramasActivos([])).resolves.toEqual([]);
    expect(prisma.cronogramas.findMany).not.toHaveBeenCalled();
  });
});
