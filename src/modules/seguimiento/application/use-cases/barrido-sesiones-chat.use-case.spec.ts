import { Logger } from '@nestjs/common';
import type { VariablesEtiquetadasPort } from '../../../chat/application/ports/variables-etiquetadas.port';
import type { ConsolidacionChatPort } from '../ports/consolidacion-chat.port';
import { BarridoSesionesChatUseCase } from './barrido-sesiones-chat.use-case';
import type { ConsolidarSesionChatUseCase } from './consolidar-sesion-chat.use-case';

describe('BarridoSesionesChatUseCase (RF-75)', () => {
  it('devuelve cuántas abandonadas y pendientes consolidó, sin contar las fallidas', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const barrido = new BarridoSesionesChatUseCase(
      {
        listarCandidatasAbandono: () =>
          Promise.resolve([{ id_sesion: 's1' }, { id_sesion: 's2' }]),
      } as unknown as VariablesEtiquetadasPort,
      {
        listarPendientes: () => Promise.resolve([{ id_sesion: 'p1' }]),
        obtenerHorasAbandono: () => Promise.resolve(24),
        excluirAbandonosProcesados: () => Promise.resolve(new Set()),
        retroetiquetarProvisionales: () => Promise.resolve(),
      } as unknown as ConsolidacionChatPort,
      {
        execute: ({ id_sesion }: { id_sesion: string }) =>
          Promise.resolve({
            resultado: id_sesion === 's2' ? 'FALLIDA' : 'EXITOSA',
          }),
      } as unknown as ConsolidarSesionChatUseCase,
    );

    await expect(barrido.execute()).resolves.toEqual({
      abandonadas: 1,
      reintentadas: 1,
    });
    jest.restoreAllMocks();
  });
});
