import { esEndpointPushPermitido } from './endpoint-push.policy';

describe('esEndpointPushPermitido', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ])('acepta %s', (endpoint) => {
    expect(esEndpointPushPermitido(endpoint)).toBe(true);
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://localhost/push',
    'https://127.0.0.1/push',
    'https://169.254.169.254/latest/meta-data',
    'https://fcm.googleapis.com.evil.com/x',
    'https://evilfcm.googleapis.com.example.org/x',
    'https://user:clave@fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'ftp://fcm.googleapis.com/x',
    'no es una url',
    '',
  ])('rechaza %s', (endpoint) => {
    expect(esEndpointPushPermitido(endpoint)).toBe(false);
  });

  it('rechaza endpoints de más de 2048 caracteres', () => {
    expect(
      esEndpointPushPermitido(`https://fcm.googleapis.com/${'a'.repeat(2048)}`),
    ).toBe(false);
  });
});
