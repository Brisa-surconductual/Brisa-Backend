import type { ExecutionContext } from '@nestjs/common';
import { RecursoNarrativoAjenoException } from '../../application/exceptions/recurso-narrativo-ajeno.exception';
import type { RegistrarAccesoAjenoService } from '../../application/services/registrar-acceso-ajeno.service';
import { RechazarIdUsuarioAjenoGuard } from './rechazar-id-usuario-ajeno.guard';

const propio = '1a7da199-454a-4626-8dff-0a29d0db76c8';
const ajeno = '141c7c48-2eeb-4710-97e0-699479a2fd96';
const idSesion = '8a9b0c1d-2e3f-4a4b-8c5d-6e7f8a9b0c1d';

const contexto = (partes: object): ExecutionContext =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({
        ip: '127.0.0.1',
        path: '/m06/perfil',
        autenticacion: {
          usuario: { id_usuario: propio },
          sesion: { id_sesion: idSesion },
        },
        ...partes,
      }),
    }),
  }) as unknown as ExecutionContext;

describe('RechazarIdUsuarioAjenoGuard (RF-118)', () => {
  const denegar = jest.fn<Promise<never>, unknown[]>();
  const guard = new RechazarIdUsuarioAjenoGuard({
    denegar,
  } as unknown as RegistrarAccesoAjenoService);

  beforeEach(() => {
    denegar.mockReset().mockRejectedValue(new RecursoNarrativoAjenoException());
  });

  it.each([
    { params: { id_usuario: ajeno } },
    { query: { id_usuario: ajeno } },
    { body: { id_usuario: ajeno } },
    { query: { idUsuario: ajeno } },
    { query: { id_usuario: [propio, ajeno] } },
  ])('deniega y registra un id_usuario ajeno en %p', async (partes) => {
    await expect(guard.canActivate(contexto(partes))).rejects.toThrow(
      RecursoNarrativoAjenoException,
    );
    expect(denegar).toHaveBeenCalledWith(
      {
        idUsuario: propio,
        idSesionAutenticacion: idSesion,
        direccionIp: '127.0.0.1',
      },
      null,
      '/m06/perfil',
    );
  });

  it.each([
    {},
    { body: undefined, query: {}, params: {} },
    { query: { id_usuario: propio.toUpperCase() } },
  ])('deja pasar la petición %p', async (partes) => {
    await expect(guard.canActivate(contexto(partes))).resolves.toBe(true);
    expect(denegar).not.toHaveBeenCalled();
  });
});
