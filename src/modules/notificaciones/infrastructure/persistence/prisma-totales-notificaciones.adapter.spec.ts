import type { PrismaService } from '../../../../../prisma/prisma.service';
import { PrismaTotalesNotificacionesAdapter } from './prisma-totales-notificaciones.adapter';

describe('RF-165: lectura de totales del historial', () => {
  const groupBy = jest.fn();
  const adaptador = new PrismaTotalesNotificacionesAdapter({
    historial: { groupBy },
  } as unknown as PrismaService);

  beforeEach(() => groupBy.mockReset().mockResolvedValue([]));

  it.each([
    [
      '2026-12-01',
      '2026-12-14',
      '2026-12-01T05:00:00.000Z',
      '2026-12-15T05:00:00.000Z',
    ],
    [
      '2026-12-31',
      '2026-12-31',
      '2026-12-31T05:00:00.000Z',
      '2027-01-01T05:00:00.000Z',
    ],
  ])(
    'del %s al %s usa los días completos de Colombia',
    async (fecha_inicio, fecha_fin, desde, hasta) => {
      await adaptador.consultar({ fecha_inicio, fecha_fin });

      expect(groupBy).toHaveBeenCalledTimes(1);
      expect(groupBy).toHaveBeenCalledWith({
        by: ['estado_entrega', 'causa', 'tipo_mensaje'],
        where: { creado_en: { gte: new Date(desde), lt: new Date(hasta) } },
        _count: { _all: true },
      });
    },
  );

  it('convierte los grupos de la consulta en totales', async () => {
    groupBy.mockResolvedValue([
      {
        estado_entrega: 'FALLIDA',
        causa: 'TTL_SUPERADO',
        tipo_mensaje: 'MOTIVACIONAL',
        _count: { _all: 5 },
      },
    ]);

    await expect(
      adaptador.consultar({
        fecha_inicio: '2026-12-01',
        fecha_fin: '2026-12-01',
      }),
    ).resolves.toMatchObject({
      total: 5,
      por_estado: { FALLIDA: 5 },
      por_causa: { TTL_SUPERADO: 5 },
      por_tipo: { MOTIVACIONAL: 5 },
    });
  });
});
