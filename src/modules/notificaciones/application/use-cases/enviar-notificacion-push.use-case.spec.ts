import type { ResultadoWebPush } from '../../domain/ports/web-push.port';
import type {
  EnvioPush,
  ResultadoIntentoEnvio,
  SolicitudEnvioPush,
  SuscripcionPush,
} from '../../domain/push.types';
import { ConfiguracionPush } from '../ports/configuracion-push';
import { EnviarNotificacionPushUseCase } from './enviar-notificacion-push.use-case';

const ID = '5b0e8c1a-7d2f-4e63-9a1b-2c3d4e5f6a7b';
const suscripcion = (n: number): SuscripcionPush => ({
  idSuscripcion: `s${n}`,
  idUsuario: 'u1',
  endpoint: `https://fcm.googleapis.com/fcm/send/${n}`,
  p256dh: 'p',
  auth: 'a',
});
const solicitud: SolicitudEnvioPush = {
  idNotificacion: ID,
  idUsuario: 'u1',
  payload: { cuerpo: 'Hola', destino: 'CHAT' },
  ttlSegundos: 14_400,
};

function crearCaso(
  respuestas: ResultadoWebPush[],
  suscripciones = [1, 2].map(suscripcion),
) {
  const envio: EnvioPush = {
    idEnvio: 'e1',
    idNotificacion: ID,
    idUsuario: 'u1',
    payload: solicitud.payload,
    urgencia: 'normal',
    topic: null,
    expiraEn: new Date(Date.now() + 14_400_000),
    estado: 'EN_PROCESO',
    intentos: 0,
    causa: null,
    entregadoEn: null,
  };
  const envios = {
    crear: jest.fn().mockResolvedValue({ creado: true, envio }),
    guardarResultado: jest.fn().mockResolvedValue(undefined),
    intentarProtegido: async (
      e: EnvioPush,
      ejecutar: (sosActivo: boolean) => Promise<ResultadoIntentoEnvio>,
    ) => {
      const resultado = await ejecutar(false);
      await envios.guardarResultado(e.idEnvio, resultado);
      return resultado;
    },
  };
  const repositorioSuscripciones = {
    listarDeUsuario: jest.fn().mockResolvedValue(suscripciones),
    eliminarPorEndpoint: jest.fn().mockResolvedValue(undefined),
  };
  const enviar = jest.fn();
  respuestas.forEach((r) => enviar.mockResolvedValueOnce(r));
  const webPush = { disponible: () => true, enviar };
  const preferencias = {
    desactivadas: jest.fn().mockResolvedValue(new Set<string>()),
  };
  const caso = new EnviarNotificacionPushUseCase(
    envios as never,
    repositorioSuscripciones as never,
    webPush,
    new ConfiguracionPush(),
    preferencias,
  );
  return {
    caso,
    envios,
    repositorioSuscripciones,
    enviar,
    envio,
    preferencias,
  };
}

describe('EnviarNotificacionPushUseCase (RF-94)', () => {
  it('con TTL cero o negativo reporta EXPIRADA sin intentar la entrega', async () => {
    const { caso, envios, enviar } = crearCaso([]);
    const resultado = await caso.execute({ ...solicitud, ttlSegundos: 0 });
    expect(resultado).toMatchObject({
      estado: 'EXPIRADA',
      causa: 'TTL_EXPIRADO_EN_INVOCACION',
      intentos: 0,
    });
    expect(envios.crear).not.toHaveBeenCalled();
    expect(enviar).not.toHaveBeenCalled();
  });

  it('rechaza un payload demasiado grande', async () => {
    const { caso, enviar } = crearCaso([]);
    const resultado = await caso.execute({
      ...solicitud,
      payload: { cuerpo: 'x'.repeat(4000) },
    });
    expect(resultado).toMatchObject({
      estado: 'FALLIDA',
      causa: 'PAYLOAD_INVALIDO',
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('una invocación duplicada devuelve el estado existente sin reenviar', async () => {
    const { caso, envios, enviar, envio } = crearCaso([]);
    envios.crear.mockResolvedValue({
      creado: false,
      envio: { ...envio, estado: 'ENTREGADA', intentos: 1 },
    });
    const resultado = await caso.execute(solicitud);
    expect(resultado).toMatchObject({ estado: 'ENTREGADA', intentos: 1 });
    expect(enviar).not.toHaveBeenCalled();
    expect(envios.guardarResultado).not.toHaveBeenCalled();
  });

  it('sin suscripciones es FALLIDA con SUSCRIPCION_NO_REGISTRADA', async () => {
    const { caso, enviar } = crearCaso([], []);
    const resultado = await caso.execute(solicitud);
    expect(resultado).toMatchObject({
      estado: 'FALLIDA',
      causa: 'SUSCRIPCION_NO_REGISTRADA',
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('es ENTREGADA si al menos una suscripción acepta, y elimina la expirada', async () => {
    const { caso, repositorioSuscripciones } = crearCaso([
      { tipo: 'SUSCRIPCION_EXPIRADA' },
      { tipo: 'ACEPTADA' },
    ]);
    const resultado = await caso.execute(solicitud);
    expect(resultado).toMatchObject({ estado: 'ENTREGADA', intentos: 1 });
    expect(resultado.entregadoEn).toBeInstanceOf(Date);
    expect(repositorioSuscripciones.eliminarPorEndpoint).toHaveBeenCalledTimes(
      1,
    );
    expect(repositorioSuscripciones.eliminarPorEndpoint).toHaveBeenCalledWith(
      'https://fcm.googleapis.com/fcm/send/1',
    );
  });

  it('si todas expiraron es FALLIDA con SUSCRIPCION_INVALIDA y no reintenta', async () => {
    const { caso, envios } = crearCaso([
      { tipo: 'SUSCRIPCION_EXPIRADA' },
      { tipo: 'SUSCRIPCION_EXPIRADA' },
    ]);
    const resultado = await caso.execute(solicitud);
    expect(resultado).toMatchObject({
      estado: 'FALLIDA',
      causa: 'SUSCRIPCION_INVALIDA',
    });
    expect(envios.guardarResultado).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ proximoIntentoEn: null }),
    );
  });

  it('ante un error transitorio queda PENDIENTE y agenda el reintento a 30 s', async () => {
    const { caso, envios } = crearCaso(
      [{ tipo: 'TRANSITORIO', detalle: 'HTTP_503' }],
      [suscripcion(1)],
    );
    const antes = Date.now();
    const resultado = await caso.execute(solicitud);
    expect(resultado).toMatchObject({ estado: 'PENDIENTE', intentos: 1 });
    const [, guardado] = envios.guardarResultado.mock.calls[0] as [
      string,
      ResultadoIntentoEnvio,
    ];
    const espera = (guardado.proximoIntentoEn?.getTime() ?? 0) - antes;
    expect(espera).toBeGreaterThanOrEqual(29_000);
    expect(espera).toBeLessThanOrEqual(31_000);
  });

  it('agotados los reintentos es FALLIDA con MAX_REINTENTOS_ALCANZADO', async () => {
    const { caso, envio } = crearCaso(
      [{ tipo: 'TRANSITORIO', detalle: 'HTTP_503' }],
      [suscripcion(1)],
    );
    const resultado = await caso.intentar({ ...envio, intentos: 3 });
    expect(resultado).toMatchObject({
      estado: 'FALLIDA',
      causa: 'MAX_REINTENTOS_ALCANZADO',
      intentos: 4,
    });
  });

  it('si el TTL restante no alcanza para el reintento es EXPIRADA', async () => {
    const { caso, envio } = crearCaso(
      [{ tipo: 'TRANSITORIO', detalle: 'HTTP_503' }],
      [suscripcion(1)],
    );
    const resultado = await caso.intentar({
      ...envio,
      expiraEn: new Date(Date.now() + 10_000),
    });
    expect(resultado).toMatchObject({
      estado: 'EXPIRADA',
      causa: 'TTL_EXPIRADO_EN_REINTENTO',
    });
  });

  it('un envío ya vencido al reintentar es EXPIRADA y no envía', async () => {
    const { caso, envio, enviar } = crearCaso([]);
    const resultado = await caso.intentar({
      ...envio,
      expiraEn: new Date(Date.now() - 1000),
    });
    expect(resultado.estado).toBe('EXPIRADA');
    expect(enviar).not.toHaveBeenCalled();
  });

  it('un rechazo definitivo del servicio push es FALLIDA con PUSH_RECHAZADO', async () => {
    const { caso } = crearCaso(
      [{ tipo: 'RECHAZADA', detalle: 'HTTP_403' }],
      [suscripcion(1)],
    );
    const resultado = await caso.execute(solicitud);
    expect(resultado).toMatchObject({
      estado: 'FALLIDA',
      causa: 'PUSH_RECHAZADO',
    });
  });

  it('RF-96: con las notificaciones desactivadas queda CANCELADA y no se envía', async () => {
    const { caso, envios, enviar, preferencias } = crearCaso([]);
    preferencias.desactivadas.mockResolvedValue(new Set(['u1']));
    const resultado = await caso.execute(solicitud);
    expect(resultado).toMatchObject({
      estado: 'CANCELADA',
      causa: 'OPT_OUT_ACTIVO',
    });
    expect(enviar).not.toHaveBeenCalled();
    expect(envios.guardarResultado).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ estado: 'CANCELADA', causa: 'OPT_OUT_ACTIVO' }),
    );
  });

  it('sin claves VAPID es FALLIDA con PUSH_NO_CONFIGURADO', async () => {
    const { envios, repositorioSuscripciones } = crearCaso([]);
    const sinPush = new EnviarNotificacionPushUseCase(
      envios as never,
      repositorioSuscripciones as never,
      { disponible: () => false, enviar: jest.fn() },
      new ConfiguracionPush(),
      { desactivadas: jest.fn().mockResolvedValue(new Set()) },
    );
    const resultado = await sinPush.execute(solicitud);
    expect(resultado).toMatchObject({
      estado: 'FALLIDA',
      causa: 'PUSH_NO_CONFIGURADO',
    });
  });

  it('RF-170: quien invoca no indica el título y el envío sale firmado por Brisa', async () => {
    const { caso, envios, enviar, envio } = crearCaso(
      [{ tipo: 'ACEPTADA' }],
      [suscripcion(1)],
    );
    const payload = { cuerpo: 'Hola' };
    envios.crear.mockResolvedValue({
      creado: true,
      envio: { ...envio, payload },
    });
    const resultado = await caso.execute({ ...solicitud, payload });
    expect(resultado.estado).toBe('ENTREGADA');
    const [, mensaje] = enviar.mock.calls[0] as [unknown, { cuerpo: string }];
    expect(JSON.parse(mensaje.cuerpo)).toEqual({
      id_notificacion: ID,
      titulo: 'Brisa',
      cuerpo: 'Hola',
    });
  });

  it('RF-170: un envío ya encolado con otro título sale firmado por Brisa', async () => {
    const { caso, enviar, envio } = crearCaso(
      [{ tipo: 'ACEPTADA' }],
      [suscripcion(1)],
    );
    const payload = { titulo: 'Otro', cuerpo: 'Hola' };
    await caso.intentar({ ...envio, payload });
    const [, mensaje] = enviar.mock.calls[0] as [unknown, { cuerpo: string }];
    expect(JSON.parse(mensaje.cuerpo)).toEqual({
      id_notificacion: ID,
      titulo: 'Brisa',
      cuerpo: 'Hola',
    });
  });
});
