import { rechazoHttp } from '../../../../../../test/support/excepciones-http';
import { ContenidoCronogramaRepository } from '../../../domain/repositories/contenido-cronograma.repository';
import { ReordenarContenidoTemporalService } from '../../service/reordenar-contenido-temporal.service';
import { EliminarAsociacionContenidoUnidadTemporalUseCase } from './eliminar-asosiacion-contenido-unidad-temporal.use-case';

describe('Desvincular un contenido de su unidad', () => {
  const eliminar = jest.fn();
  const usaContenido = jest.fn();
  const caso = new EliminarAsociacionContenidoUnidadTemporalUseCase(
    {
      obtenerPorIdContenidoCronograma: () =>
        Promise.resolve({
          id_unidad_temporal: 'unidad',
          id_contenido: 'contenido',
          validarEliminacion: () => undefined,
        }),
      obtnerPorIdUnidadTemporal: () => Promise.resolve([]),
      eliminar,
    } as unknown as ContenidoCronogramaRepository,
    new ReordenarContenidoTemporalService(),
    { consultar: jest.fn(), usaContenido },
  );

  it('rechaza con 409 si un nodo de la conversación lo usa', async () => {
    usaContenido.mockResolvedValue(true);

    await expect(
      rechazoHttp(caso.execute({ id_contenido_cronograma: 'cc' })),
    ).rejects.toMatchObject({
      status: 409,
      response: { codigo: 'CONTENIDO_USADO_EN_FLUJO' },
    });
    expect(usaContenido).toHaveBeenCalledWith('unidad', 'contenido');
    expect(eliminar).not.toHaveBeenCalled();
  });

  it('lo desvincula si ningún nodo lo usa', async () => {
    usaContenido.mockResolvedValue(false);

    await caso.execute({ id_contenido_cronograma: 'cc' });

    expect(eliminar).toHaveBeenCalledWith('cc');
  });
});
