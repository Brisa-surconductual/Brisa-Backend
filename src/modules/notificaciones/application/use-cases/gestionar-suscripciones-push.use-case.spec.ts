import { NotificacionesError } from '../../domain/push.types';
import {
  RegistrarSuscripcionPushUseCase,
  VerificarSuscripcionPushUseCase,
} from './gestionar-suscripciones-push.use-case';

const endpoint = 'https://fcm.googleapis.com/fcm/send/nuevo';

describe('RegistrarSuscripcionPushUseCase', () => {
  const repositorio = {
    guardar: jest.fn().mockResolvedValue(undefined),
    eliminarDeUsuario: jest.fn().mockResolvedValue(undefined),
  };
  const caso = new RegistrarSuscripcionPushUseCase(repositorio as never);
  beforeEach(() => jest.clearAllMocks());

  it('guarda la suscripción del usuario', async () => {
    await caso.execute({ idUsuario: 'u1', endpoint, p256dh: 'p', auth: 'a' });
    expect(repositorio.guardar).toHaveBeenCalledWith(
      expect.objectContaining({ idUsuario: 'u1', endpoint }),
    );
    expect(repositorio.eliminarDeUsuario).not.toHaveBeenCalled();
  });

  it('al renovar elimina la suscripción anterior', async () => {
    await caso.execute({
      idUsuario: 'u1',
      endpoint,
      p256dh: 'p',
      auth: 'a',
      endpointAnterior: 'https://fcm.googleapis.com/fcm/send/viejo',
    });
    expect(repositorio.eliminarDeUsuario).toHaveBeenCalledWith(
      'u1',
      'https://fcm.googleapis.com/fcm/send/viejo',
    );
  });

  it('rechaza endpoints que no son de un servicio push conocido', async () => {
    await expect(
      caso.execute({
        idUsuario: 'u1',
        endpoint: 'https://169.254.169.254/latest',
        p256dh: 'p',
        auth: 'a',
      }),
    ).rejects.toBeInstanceOf(NotificacionesError);
    expect(repositorio.guardar).not.toHaveBeenCalled();
  });
});

describe('VerificarSuscripcionPushUseCase', () => {
  it('devuelve si el dispositivo sigue suscrito', async () => {
    const verificar = jest.fn().mockResolvedValue(true);
    const caso = new VerificarSuscripcionPushUseCase({ verificar } as never);
    await expect(caso.execute('u1', endpoint)).resolves.toBe(true);
    expect(verificar).toHaveBeenCalledWith('u1', endpoint);
  });
});
