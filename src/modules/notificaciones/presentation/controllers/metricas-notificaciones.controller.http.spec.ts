import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { ConsultarMetricasNotificacionesUseCase } from '../../application/use-cases/consultar-metricas-notificaciones.use-case';
import {
  type LecturaMetricasNotificaciones,
  MetricasNotificacionesRepository,
} from '../../domain/repositories/metricas-notificaciones.repository';
import { MetricasTokenGuard } from '../guards/metricas-token.guard';
import { MetricasNotificacionesController } from './metricas-notificaciones.controller';

const ruta = '/notificaciones/metricas';
const token = 'clave-de-prueba-de-las-metricas';

describe('Métricas de la cola de notificaciones (RF-97)', () => {
  let app: INestApplication<Server>;
  const leer = jest.fn<Promise<LecturaMetricasNotificaciones>, []>();
  const anterior = process.env.NOTIFICACIONES_METRICAS_TOKEN;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [MetricasNotificacionesController],
      providers: [
        MetricasTokenGuard,
        ConsultarMetricasNotificacionesUseCase,
        { provide: MetricasNotificacionesRepository, useValue: { leer } },
      ],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();
  });
  beforeEach(() => {
    process.env.NOTIFICACIONES_METRICAS_TOKEN = token;
    leer.mockReset().mockResolvedValue({
      colaDegradada: 0,
      pendientes: 0,
      permanenciaEntregadasSegundos: null,
      antiguedadEnEsperaSegundos: null,
      expiradas: 0,
      finalizadas: 0,
    });
  });
  afterAll(async () => {
    await app.close();
    if (anterior === undefined)
      delete process.env.NOTIFICACIONES_METRICAS_TOKEN;
    else process.env.NOTIFICACIONES_METRICAS_TOKEN = anterior;
  });

  const consultar = (autorizacion?: string) => {
    const peticion = request(app.getHttpServer()).get(ruta);
    return autorizacion
      ? peticion.set('Authorization', autorizacion)
      : peticion;
  };

  it.each([undefined, '', '   '])(
    'responde 404 cuando la variable está ausente o vacía (%j)',
    async (valor) => {
      if (valor === undefined) delete process.env.NOTIFICACIONES_METRICAS_TOKEN;
      else process.env.NOTIFICACIONES_METRICAS_TOKEN = valor;
      await consultar(`Bearer ${token}`).expect(404);
      expect(leer).not.toHaveBeenCalled();
    },
  );

  it('ignora los espacios que rodean la clave configurada', async () => {
    process.env.NOTIFICACIONES_METRICAS_TOKEN = `  ${token} \n`;
    await consultar(`Bearer ${token}`).expect(200);
  });

  it.each([
    ['sin encabezado', undefined],
    ['clave incorrecta', 'Bearer otra-clave'],
    ['clave con un prefijo correcto', `Bearer ${token.slice(0, -1)}`],
    ['clave sin esquema', token],
    ['otro esquema', `Basic ${token}`],
    ['Bearer vacío', 'Bearer '],
  ])('responde 401 con %s', async (_caso, autorizacion) => {
    const respuesta = await consultar(autorizacion).expect(401);
    expect(respuesta.body).toEqual({
      statusCode: 401,
      error: 'Unauthorized',
      message: 'Credencial de métricas ausente o inválida.',
    });
    expect(leer).not.toHaveBeenCalled();
  });

  it('responde ceros en formato de texto Prometheus con la cola vacía', async () => {
    const respuesta = await consultar(`Bearer ${token}`).expect(200);
    // Express puede reordenar los parámetros del tipo de contenido.
    const tipo = respuesta.headers['content-type'].split('; ');
    expect(tipo.sort()).toEqual([
      'charset=utf-8',
      'text/plain',
      'version=0.0.4',
    ]);
    expect(respuesta.headers['cache-control']).toBe('no-store');
    const lineas = respuesta.text.trimEnd().split('\n');
    expect(respuesta.text.endsWith('\n')).toBe(true);
    const muestras = lineas.filter((l) => !l.startsWith('#'));
    expect(muestras).toEqual([
      'brisa_notificaciones_cola_degradada 0',
      'brisa_notificaciones_pendientes 0',
      'brisa_notificaciones_entregadas_permanencia_promedio_seconds 0',
      'brisa_notificaciones_cola_degradada_antiguedad_promedio_seconds 0',
      'brisa_notificaciones_expiradas_ratio 0',
    ]);
    for (const muestra of muestras) {
      const nombre = muestra.split(' ')[0];
      expect(lineas).toContain(`# TYPE ${nombre} gauge`);
      expect(lineas.some((l) => l.startsWith(`# HELP ${nombre} `))).toBe(true);
    }
  });

  it('calcula la proporción de expiradas sobre las finalizadas', async () => {
    leer.mockResolvedValue({
      colaDegradada: 4,
      pendientes: 6,
      permanenciaEntregadasSegundos: 60.5,
      antiguedadEnEsperaSegundos: 250,
      expiradas: 1,
      finalizadas: 4,
    });
    const { text } = await consultar(`Bearer ${token}`).expect(200);
    expect(text).toContain('\nbrisa_notificaciones_cola_degradada 4\n');
    expect(text).toContain('\nbrisa_notificaciones_pendientes 6\n');
    expect(text).toContain('promedio_seconds 60.5\n');
    expect(text).toContain('antiguedad_promedio_seconds 250\n');
    expect(text).toContain('\nbrisa_notificaciones_expiradas_ratio 0.25\n');
  });

  it('nunca escribe la clave en los logs ni en la respuesta', async () => {
    const espias = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map(
      (nivel) => jest.spyOn(Logger.prototype, nivel),
    );
    const bien = await consultar(`Bearer ${token}`).expect(200);
    const mal = await consultar('Bearer intento-incorrecto').expect(401);
    const escrito = JSON.stringify(espias.flatMap((e) => e.mock.calls));
    for (const texto of [escrito, bien.text, mal.text]) {
      expect(texto).not.toContain(token);
      expect(texto).not.toContain('intento-incorrecto');
    }
    jest.restoreAllMocks();
  });
});
