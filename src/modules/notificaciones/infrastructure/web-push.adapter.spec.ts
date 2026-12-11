import * as webpush from 'web-push';
import { clasificarError, WebPushAdapter } from './web-push.adapter';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

const suscripcion = {
  idSuscripcion: 's1',
  idUsuario: 'u1',
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  p256dh: 'p',
  auth: 'a',
};
const mensaje = {
  cuerpo: '{}',
  ttlSegundos: 120,
  urgencia: 'normal' as const,
  topic: 'abc123',
};

describe('clasificarError (RF-94)', () => {
  it.each([404, 410])('HTTP %i es suscripción expirada', (statusCode) => {
    expect(clasificarError({ statusCode })).toEqual({
      tipo: 'SUSCRIPCION_EXPIRADA',
    });
  });

  it.each([408, 429, 500, 502, 503])('HTTP %i es transitorio', (statusCode) => {
    expect(clasificarError({ statusCode }).tipo).toBe('TRANSITORIO');
  });

  it.each([400, 401, 403, 413])(
    'HTTP %i es rechazo definitivo',
    (statusCode) => {
      expect(clasificarError({ statusCode }).tipo).toBe('RECHAZADA');
    },
  );

  it('un error sin código HTTP (red, timeout) es transitorio', () => {
    expect(clasificarError(new Error('ETIMEDOUT')).tipo).toBe('TRANSITORIO');
  });
});

describe('WebPushAdapter', () => {
  const variables = { ...process.env };
  afterEach(() => {
    process.env = { ...variables };
    jest.clearAllMocks();
  });

  it('queda deshabilitado sin claves VAPID', () => {
    delete process.env.VAPID_PRIVATE_KEY;
    const adaptador = new WebPushAdapter();
    adaptador.onModuleInit();
    expect(adaptador.disponible()).toBe(false);
    expect(webpush.setVapidDetails).not.toHaveBeenCalled();
  });

  it('se habilita con las tres variables y envía con TTL, urgencia y topic', async () => {
    process.env.VAPID_SUBJECT = 'mailto:a@example.com';
    process.env.VAPID_PUBLIC_KEY = 'pub';
    process.env.VAPID_PRIVATE_KEY = 'priv';
    (webpush.sendNotification as jest.Mock).mockResolvedValue({});
    const adaptador = new WebPushAdapter();
    adaptador.onModuleInit();

    expect(adaptador.disponible()).toBe(true);
    await expect(adaptador.enviar(suscripcion, mensaje)).resolves.toEqual({
      tipo: 'ACEPTADA',
    });
    expect(webpush.sendNotification).toHaveBeenCalledWith(
      { endpoint: suscripcion.endpoint, keys: { p256dh: 'p', auth: 'a' } },
      '{}',
      expect.objectContaining({ TTL: 120, urgency: 'normal', topic: 'abc123' }),
    );
  });

  it('traduce un 410 del servicio push', async () => {
    process.env.VAPID_SUBJECT = 'mailto:a@example.com';
    process.env.VAPID_PUBLIC_KEY = 'pub';
    process.env.VAPID_PRIVATE_KEY = 'priv';
    (webpush.sendNotification as jest.Mock).mockRejectedValue({
      statusCode: 410,
    });
    const adaptador = new WebPushAdapter();
    adaptador.onModuleInit();
    await expect(adaptador.enviar(suscripcion, mensaje)).resolves.toEqual({
      tipo: 'SUSCRIPCION_EXPIRADA',
    });
  });

  it('omite un topic con caracteres no permitidos', async () => {
    process.env.VAPID_SUBJECT = 'mailto:a@example.com';
    process.env.VAPID_PUBLIC_KEY = 'pub';
    process.env.VAPID_PRIVATE_KEY = 'priv';
    (webpush.sendNotification as jest.Mock).mockResolvedValue({});
    const adaptador = new WebPushAdapter();
    adaptador.onModuleInit();
    await adaptador.enviar(suscripcion, { ...mensaje, topic: 'no válido!' });
    const [[, , opciones]] = (webpush.sendNotification as jest.Mock).mock
      .calls as [[unknown, unknown, object]];
    expect(opciones).not.toHaveProperty('topic');
  });
});
