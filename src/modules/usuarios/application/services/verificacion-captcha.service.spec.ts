import {
  CaptchaInvalidoException,
  CaptchaNoDisponibleException,
} from '../../domain/exeption/control-intentos-autenticacion.exception';
import { VerificacionCaptchaService } from './verificacion-captcha.service';

describe('VerificacionCaptchaService', () => {
  const verificar = jest.fn<Promise<boolean>, [string, string, AbortSignal]>();
  const crear = (activo = true) =>
    new VerificacionCaptchaService({ verificar }, { activo: () => activo });

  beforeEach(() => verificar.mockReset());
  afterEach(() => jest.useRealTimers());

  it('acepta un token válido', async () => {
    verificar.mockResolvedValue(true);
    await expect(crear().exigir(' t ', '192.0.2.1')).resolves.toBeUndefined();
    expect(verificar).toHaveBeenCalledWith(
      't',
      '192.0.2.1',
      expect.any(AbortSignal),
    );
  });

  it.each([undefined, '', '   '])(
    'rechaza el token ausente (%p)',
    async (t) => {
      await expect(crear().exigir(t, 'ip')).rejects.toBeInstanceOf(
        CaptchaInvalidoException,
      );
      expect(verificar).not.toHaveBeenCalled();
    },
  );

  it('rechaza el token inválido', async () => {
    verificar.mockResolvedValue(false);
    await expect(crear().exigir('t', 'ip')).rejects.toBeInstanceOf(
      CaptchaInvalidoException,
    );
  });

  it('con el proveedor caído falla cerrado', async () => {
    verificar.mockRejectedValue(new Error('red'));
    await expect(crear().exigir('t', 'ip')).rejects.toBeInstanceOf(
      CaptchaNoDisponibleException,
    );
  });

  it('corta a los 3 s y cancela la llamada', async () => {
    jest.useFakeTimers();
    let senal: AbortSignal | undefined;
    verificar.mockImplementation((_t, _ip, signal) => {
      senal = signal;
      return new Promise<boolean>(() => undefined);
    });
    const resultado = expect(crear().exigir('t', 'ip')).rejects.toBeInstanceOf(
      CaptchaNoDisponibleException,
    );
    await jest.advanceTimersByTimeAsync(3000);
    await resultado;
    expect(senal?.aborted).toBe(true);
  });

  it('apagado no verifica nada', async () => {
    await expect(crear(false).exigir(undefined, 'ip')).resolves.toBeUndefined();
    expect(verificar).not.toHaveBeenCalled();
    expect(crear(false).activo()).toBe(false);
  });
});
