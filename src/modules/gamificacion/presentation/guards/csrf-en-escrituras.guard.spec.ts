import type { ExecutionContext } from '@nestjs/common';
import type { CsrfSessionGuard } from '../../../usuarios/presentation/guards/csrf-session.guard';
import { CsrfEnEscriturasGuard } from './csrf-en-escrituras.guard';

const contexto = (method: string): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ method }) }),
  }) as unknown as ExecutionContext;

describe('CsrfEnEscriturasGuard (RF-118)', () => {
  const canActivate = jest.fn<Promise<boolean>, [ExecutionContext]>();
  const guard = new CsrfEnEscriturasGuard({
    canActivate,
  } as unknown as CsrfSessionGuard);

  beforeEach(() => {
    canActivate.mockReset().mockRejectedValue(new Error('CSRF inválido'));
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
    'exige el token CSRF en %s',
    async (metodo) => {
      await expect(guard.canActivate(contexto(metodo))).rejects.toThrow(
        'CSRF inválido',
      );
    },
  );

  it.each(['GET', 'HEAD', 'OPTIONS'])(
    'no lo exige en la lectura %s',
    async (metodo) => {
      await expect(guard.canActivate(contexto(metodo))).resolves.toBe(true);
      expect(canActivate).not.toHaveBeenCalled();
    },
  );
});
