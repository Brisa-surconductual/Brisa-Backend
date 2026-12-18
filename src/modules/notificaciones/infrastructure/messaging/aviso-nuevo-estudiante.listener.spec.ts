import type { RegistrarAvisoNuevoEstudianteUseCase } from '../../application/use-cases/registrar-aviso-nuevo-estudiante.use-case';
import { AvisoNuevoEstudianteListener } from './aviso-nuevo-estudiante.listener';

describe('AvisoNuevoEstudianteListener', () => {
  it('pasa solo el id del evento, nunca el del estudiante', async () => {
    const execute = jest.fn().mockResolvedValue(undefined);
    const listener = new AvisoNuevoEstudianteListener({
      execute,
    } as unknown as RegistrarAvisoNuevoEstudianteUseCase);

    await listener.ejecutar({
      idEvento: 'evento-1',
      idUsuario: 'estudiante-1',
    });

    expect(execute).toHaveBeenCalledWith('evento-1');
  });

  it('ignora un evento sin id y no propaga errores', async () => {
    const execute = jest.fn().mockRejectedValue(new Error('falla'));
    const listener = new AvisoNuevoEstudianteListener({
      execute,
    } as unknown as RegistrarAvisoNuevoEstudianteUseCase);

    await listener.ejecutar({});
    expect(execute).not.toHaveBeenCalled();
    await expect(listener.ejecutar({ idEvento: 'e' })).resolves.toBeUndefined();
  });
});
