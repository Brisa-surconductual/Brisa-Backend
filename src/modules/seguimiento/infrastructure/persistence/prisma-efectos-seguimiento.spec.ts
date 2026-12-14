import type { Prisma } from '@prisma/client';
import { PrismaEfectosSeguimiento } from './prisma-efectos-seguimiento';

describe('PrismaEfectosSeguimiento.encolar', () => {
  const variables = { ...process.env };
  afterEach(() => {
    process.env = { ...variables };
  });

  it.each([
    [undefined, 2],
    ['500', 0.5],
  ])(
    'con SEGUIMIENTO_RECALCULO_VENTANA_MS=%s encola con una ventana de %s s',
    async (ventana, segundos) => {
      if (ventana) process.env.SEGUIMIENTO_RECALCULO_VENTANA_MS = ventana;
      const $queryRaw = jest
        .fn<Promise<unknown[]>, unknown[]>()
        .mockResolvedValue([]);
      await new PrismaEfectosSeguimiento({
        $queryRaw,
      } as unknown as Prisma.TransactionClient).encolar(
        'u1',
        'NUEVA_SESION_CHAT',
        null,
      );

      expect($queryRaw.mock.calls[0].slice(1)).toContain(segundos);
    },
  );
});
