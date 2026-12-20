import type { PrismaService } from '../../../../../prisma/prisma.service';
import { PrismaCronogramaUbicacionAdapter } from './prisma-cronograma-ubicacion.adapter';

describe('PrismaCronogramaUbicacionAdapter', () => {
  it('entrega además los instantes de inicio y fin de cada unidad efectiva', async () => {
    const $queryRaw = jest.fn().mockResolvedValue([
      {
        tiene_cronograma: true,
        finalizado: false,
        unidades: [
          {
            id_unidad_temporal: 'u1',
            fecha_inicio_efectiva: '2026-12-14',
            fecha_fin_efectiva: '2026-12-20',
            inicio_instante: '2026-12-14T18:57:00+00:00',
            fin_instante: '2026-12-21T23:57:00.124+00:00',
          },
        ],
      },
    ]);
    const adaptador = new PrismaCronogramaUbicacionAdapter({
      $queryRaw,
    } as unknown as PrismaService);

    const { unidades } = await adaptador.unidadesEfectivasUsuario('u');

    expect(unidades).toEqual([
      {
        id_unidad_temporal: 'u1',
        fecha_inicio_efectiva: '2026-12-14',
        fecha_fin_efectiva: '2026-12-20',
        inicio_instante: new Date('2026-12-14T18:57:00Z'),
        fin_instante: new Date('2026-12-21T23:57:00.124Z'),
      },
    ]);
  });
});
