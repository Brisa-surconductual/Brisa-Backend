import * as nodemailer from 'nodemailer';
import { BrevoEmailService } from './brevo-email.service';
import { MailjetEmailService } from './mailjet-email.service';
import { NodemailerEmailService } from './nodemailer-email';
import { TemplateEngine } from './templete-engine';
import { EstadoCuenta } from '../../domain/enums/estado-cuenta';

const mockEnviar = jest.fn<Promise<unknown>, [unknown]>().mockResolvedValue({});
jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail: mockEnviar })),
}));

describe('RF-07: correos con la razón de no generar código', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      BREVO_API_KEY: 'key',
      MAILJET_API_KEY: 'key',
      MAILJET_SECRET_KEY: 'secret',
      EMAIL_FROM: 'sender@example.invalid',
      SMTP_USER: 'sender@example.invalid',
    });
    mockEnviar.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    [EstadoCuenta.BLOQUEADA, 'bloqueada'],
    [EstadoCuenta.INACTIVA, 'inactiva'],
  ] as const)(
    'renderiza el motivo %s sin código ni variables pendientes',
    async (estado, texto) => {
      const html = await TemplateEngine.renderRecuperacionNoDisponible(estado);
      expect(html).toContain('Tu cuenta está ' + texto);
      expect(html).toContain('no se generó un código');
      expect(html).not.toContain('{{');
      expect(html).not.toContain('123456');
    },
  );

  it('envía el motivo por SMTP mediante el transportador existente', async () => {
    await new NodemailerEmailService().enviarRecuperacionNoDisponible(
      'recipient@example.invalid',
      EstadoCuenta.BLOQUEADA,
    );
    expect(nodemailer.createTransport).toHaveBeenCalled();
    expect(mockEnviar).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'recipient@example.invalid',
        html: expect.stringContaining('Tu cuenta está bloqueada') as unknown,
      }),
    );
  });

  it('envía el motivo por Brevo', async () => {
    const enviar = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 201 }));
    await new BrevoEmailService().enviarRecuperacionNoDisponible(
      'recipient@example.invalid',
      EstadoCuenta.INACTIVA,
    );
    expect(enviar).toHaveBeenCalledWith(
      'https://api.brevo.com/v3/smtp/email',
      expect.objectContaining({
        body: expect.stringContaining('Tu cuenta está inactiva') as unknown,
      }),
    );
  });

  it('envía el motivo por Mailjet sin seguimiento', async () => {
    const enviar = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ Messages: [{ Status: 'success' }] }));
    await new MailjetEmailService().enviarRecuperacionNoDisponible(
      'recipient@example.invalid',
      EstadoCuenta.BLOQUEADA,
    );
    expect(enviar).toHaveBeenCalledWith(
      'https://api.mailjet.com/v3.1/send',
      expect.objectContaining({
        body: expect.stringContaining('Tu cuenta está bloqueada') as unknown,
      }),
    );
    expect(enviar.mock.calls[0][1]?.body).toContain('"TrackOpens":"disabled"');
  });
});
