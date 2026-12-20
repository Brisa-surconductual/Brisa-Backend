import { Logger } from '@nestjs/common';
import { CaptchaNoDisponibleException } from '../../domain/exeption/control-intentos-autenticacion.exception';
import { TurnstileAdapter } from './turnstile.adapter';

describe('TurnstileAdapter', () => {
  const fetcher = jest.fn<Promise<Response>, [string, RequestInit]>();
  const adapter = new TurnstileAdapter('secreto', fetcher);
  const senal = new AbortController().signal;
  const responder = (cuerpo: object, status = 200) =>
    fetcher.mockResolvedValue(new Response(JSON.stringify(cuerpo), { status }));
  const enviado = () => fetcher.mock.calls[0][1].body as URLSearchParams;

  beforeEach(() => fetcher.mockReset());

  it('llama a siteverify con secreto, token, IP y señal', async () => {
    responder({ success: true });
    await expect(adapter.verificar('t', '192.0.2.1', senal)).resolves.toBe(
      true,
    );
    const [url, opciones] = fetcher.mock.calls[0];
    expect(url).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    );
    expect(opciones.method).toBe('POST');
    expect(opciones.signal).toBe(senal);
    expect(Object.fromEntries(enviado())).toEqual({
      secret: 'secreto',
      response: 't',
      remoteip: '192.0.2.1',
    });
  });

  it('no envía una IP vacía', async () => {
    responder({ success: true });
    await adapter.verificar('t', '', senal);
    expect(enviado().has('remoteip')).toBe(false);
  });

  it.each(['invalid-input-response', 'timeout-or-duplicate'])(
    'un token rechazado (%s) devuelve false',
    async (codigo) => {
      responder({ success: false, 'error-codes': [codigo] });
      await expect(adapter.verificar('t', 'ip', senal)).resolves.toBe(false);
    },
  );

  it.each(['invalid-input-secret', 'missing-input-secret', 'internal-error'])(
    'un fallo propio o del proveedor (%s) no se culpa al usuario',
    async (codigo) => {
      responder({ success: false, 'error-codes': [codigo] });
      await expect(adapter.verificar('t', 'ip', senal)).rejects.toBeInstanceOf(
        CaptchaNoDisponibleException,
      );
    },
  );

  it('una respuesta HTTP de error o una red caída fallan', async () => {
    responder({}, 500);
    await expect(adapter.verificar('t', 'ip', senal)).rejects.toBeInstanceOf(
      CaptchaNoDisponibleException,
    );
    fetcher.mockRejectedValue(new Error('red'));
    await expect(adapter.verificar('t', 'ip', senal)).rejects.toBeInstanceOf(
      CaptchaNoDisponibleException,
    );
  });

  describe('rastro de un servicio no disponible', () => {
    let warn: jest.SpyInstance;
    beforeEach(() => {
      warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    });
    afterEach(() => warn.mockRestore());

    const fallar = () =>
      expect(
        adapter.verificar('token-x', '192.0.2.1', senal),
      ).rejects.toBeInstanceOf(CaptchaNoDisponibleException);
    const registrado = () => {
      const texto = JSON.stringify(warn.mock.calls);
      for (const dato of ['token-x', '192.0.2.1', 'secreto'])
        expect(texto).not.toContain(dato);
      return texto;
    };

    it('registra los error-codes', async () => {
      responder({ success: false, 'error-codes': ['invalid-input-secret'] });
      await fallar();
      expect(registrado()).toContain('invalid-input-secret');
    });

    it('registra el estado HTTP', async () => {
      responder({}, 502);
      await fallar();
      expect(registrado()).toContain('502');
    });

    it('registra solo el nombre del error, no su mensaje', async () => {
      fetcher.mockRejectedValue(new TypeError('falló token-x 192.0.2.1'));
      await fallar();
      expect(registrado()).toContain('TypeError');
    });

    it('un token rechazado no deja aviso', async () => {
      responder({ success: false, 'error-codes': ['invalid-input-response'] });
      await adapter.verificar('token-x', '192.0.2.1', senal);
      expect(warn).not.toHaveBeenCalled();
    });
  });
});
