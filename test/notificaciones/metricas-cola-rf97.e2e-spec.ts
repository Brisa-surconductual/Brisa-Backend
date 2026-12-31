import { EventEmitterModule } from '@nestjs/event-emitter';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Client } from 'pg';
import request from 'supertest';
import { NotificacionesModule } from '../../src/modules/notificaciones/notificaciones.module';
import { instalarFiltroGlobalDeBrisa } from '../support/excepciones-http';

const url = process.env.METRICAS_RF97_TEST_DATABASE_URL;
const urlApp = process.env.METRICAS_RF97_TEST_APP_DATABASE_URL;
const conBd = url ? describe : describe.skip;
const token = 'clave-e2e-de-metricas';

conBd('Métricas de la cola de notificaciones (RF-97) con PostgreSQL', () => {
  jest.setTimeout(60_000);
  let db: Client;
  let app: INestApplication<Server>;
  const anteriorUrl = process.env.DATABASE_URL;
  const anteriorToken = process.env.NOTIFICACIONES_METRICAS_TOKEN;
  const sensibles: string[] = [];

  function validar(urlDb: string) {
    const p = new URL(urlDb);
    if (p.hostname !== '127.0.0.1' || !p.pathname.startsWith('/brisa_rf97_'))
      throw new Error('BD local exclusiva de las métricas requerida');
  }

  async function cuenta(rol: 'ESTUDIANTE' | 'ADMINISTRATIVO') {
    const id = randomUUID();
    await db.query(
      `INSERT INTO usuario.usuarios(id_usuario,correo_electronico,contrasena_hash,rol,estado_registro,estado_cuenta,consentimiento_aceptado,registro_consumo_aceptado)
       VALUES($1,$2,'fixture',$3::usuario.rol_enum,'REGISTRO_COMPLETO','ACTIVA',true,true)`,
      [id, `${id}@example.invalid`, rol],
    );
    sensibles.push(id, `${id}@example.invalid`);
    return id;
  }

  /** Crea la notificación hace `hace` segundos y la lleva al estado pedido. */
  async function notificacion(o: {
    hace: number;
    estado?: 'PENDIENTE' | 'ENTREGADA' | 'EXPIRADA' | 'CANCELADA';
    causa?: string;
    equipo?: boolean;
    entregadaTras?: number;
    motor?: boolean;
  }) {
    const id = randomUUID();
    const usuario = await cuenta(o.equipo ? 'ADMINISTRATIVO' : 'ESTUDIANTE');
    await db.query(
      `INSERT INTO notificaciones.historial(id_notificacion,id_usuario,rol_destinatario,tipo_mensaje,texto,evento,id_evento,destino,estado_entrega,causa,creado_en)
       VALUES($1,$2,$3::usuario.rol_enum,$4::notificaciones.tipo_notificacion_enum,'Texto reservado',$5,$6,$7,'PENDIENTE',$8,now()-make_interval(secs=>$9))`,
      [
        id,
        usuario,
        o.equipo ? 'ADMINISTRATIVO' : 'ESTUDIANTE',
        o.equipo ? 'NUEVO_ESTUDIANTE' : 'RECORDATORIO_USO',
        o.equipo ? 'REGISTRO_COMPLETADO' : 'INACTIVIDAD_DIARIA',
        randomUUID(),
        o.equipo ? 'PARTICIPANTES' : 'DIARIO',
        o.causa ?? null,
        o.hace,
      ],
    );
    if (o.motor ?? !o.equipo)
      await db.query(
        `INSERT INTO notificaciones.motor_envios(id_notificacion,id_usuario,ocurrido_en,expira_en,prioridad)
         VALUES($1,$2,now(),now()+interval '1 hour',1)`,
        [id, usuario],
      );
    if (o.estado === 'ENTREGADA')
      await db.query(
        `UPDATE notificaciones.historial SET estado_entrega='ENTREGADA',causa=NULL,entregado_en=creado_en+make_interval(secs=>$2) WHERE id_notificacion=$1`,
        [id, o.entregadaTras],
      );
    else if (o.estado && o.estado !== 'PENDIENTE')
      await db.query(
        `UPDATE notificaciones.historial SET estado_entrega=$2::notificaciones.estado_entrega_enum,causa='PRUEBA' WHERE id_notificacion=$1`,
        [id, o.estado],
      );
    sensibles.push(id);
    return { id, usuario };
  }

  async function envio(
    n: { id: string; usuario: string },
    intentos: number,
    estado: 'PENDIENTE' | 'EN_PROCESO' = 'PENDIENTE',
    hace = 0,
  ) {
    await db.query(
      `INSERT INTO notificaciones.envios_push(id_notificacion,id_usuario,payload,expira_en,estado,intentos,creado_en)
       VALUES($1,$2,'{"cuerpo":"Texto reservado"}',now()+interval '1 hour',$3::notificaciones.estado_envio_push_enum,$4,now()-make_interval(secs=>$5))`,
      [n.id, n.usuario, estado, intentos, hace],
    );
  }

  async function metricas() {
    const respuesta = await request(app.getHttpServer())
      .get('/notificaciones/metricas')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const valores = Object.fromEntries(
      respuesta.text
        .split('\n')
        .filter((l) => l && !l.startsWith('#'))
        .map((l) => l.split(' '))
        .map(([nombre, valor]) => [
          nombre.replace('brisa_notificaciones_', ''),
          Number(valor),
        ]),
    );
    return { texto: respuesta.text, valores };
  }

  beforeAll(async () => {
    validar(url!);
    validar(urlApp ?? url!);
    process.env.DATABASE_URL = urlApp ?? url;
    process.env.NOTIFICACIONES_METRICAS_TOKEN = token;
    db = new Client({ connectionString: url });
    await db.connect();
    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        NotificacionesModule,
      ],
    }).compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    await db?.end();
    if (anteriorUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = anteriorUrl;
    if (anteriorToken === undefined)
      delete process.env.NOTIFICACIONES_METRICAS_TOKEN;
    else process.env.NOTIFICACIONES_METRICAS_TOKEN = anteriorToken;
  });

  it('rechaza la consulta sin clave o con una clave incorrecta', async () => {
    const servidor = app.getHttpServer();
    await request(servidor).get('/notificaciones/metricas').expect(401);
    await request(servidor)
      .get('/notificaciones/metricas')
      .set('Authorization', 'Bearer incorrecta')
      .expect(401);
  });

  it('responde ceros con la cola vacía', async () => {
    expect((await metricas()).valores).toEqual({
      cola_degradada: 0,
      pendientes: 0,
      entregadas_permanencia_promedio_seconds: 0,
      cola_degradada_antiguedad_promedio_seconds: 0,
      expiradas_ratio: 0,
    });
  });

  it('los totales coinciden con los datos, sin contar dos veces ni exponer identificadores', async () => {
    const degradada = 'SERVICIO_PUSH_NO_DISPONIBLE';
    // En cola degradada: 4 (100, 300, 200 y 400 s de antigüedad).
    await envio(await notificacion({ hace: 100, causa: degradada }), 1);
    await notificacion({ hace: 300, causa: degradada });
    await envio(await notificacion({ hace: 200, equipo: true }), 1);
    await envio(
      { id: randomUUID(), usuario: await cuenta('ESTUDIANTE') },
      1,
      'PENDIENTE',
      400,
    );
    // Pendientes por otra causa: el motor manda sobre un reintento anterior,
    // y un primer intento en curso todavía no es cola degradada.
    await envio(await notificacion({ hace: 900, causa: 'FRANJA_HORARIA' }), 2);
    await envio(await notificacion({ hace: 5, equipo: true }), 0, 'EN_PROCESO');
    // El historial ya terminó: un envío rezagado no vuelve a la cola.
    await envio(await notificacion({ hace: 50, estado: 'CANCELADA' }), 1);
    await notificacion({ hace: 600, estado: 'ENTREGADA', entregadaTras: 30 });
    await notificacion({ hace: 600, estado: 'ENTREGADA', entregadaTras: 90 });
    await notificacion({ hace: 600, estado: 'EXPIRADA' });
    // Fuera de las últimas 24 h.
    const dia = 30 * 3600;
    await notificacion({ hace: dia, estado: 'ENTREGADA', entregadaTras: 500 });
    await notificacion({ hace: dia, estado: 'EXPIRADA' });

    const { texto, valores } = await metricas();
    expect(valores.cola_degradada).toBe(4);
    expect(valores.pendientes).toBe(6);
    expect(valores.entregadas_permanencia_promedio_seconds).toBeCloseTo(60, 3);
    expect(valores.cola_degradada_antiguedad_promedio_seconds).toBeGreaterThan(
      249,
    );
    expect(valores.cola_degradada_antiguedad_promedio_seconds).toBeLessThan(
      300,
    );
    // Finalizadas en 24 h: 2 entregadas, 1 expirada y 1 cancelada.
    expect(valores.expiradas_ratio).toBe(0.25);
    for (const dato of [...sensibles, 'Texto reservado', token])
      expect(texto).not.toContain(dato);
  });

  it('sigue contando una cola atascada, por antigua que sea', async () => {
    const antes = (await metricas()).valores;
    await notificacion({
      hace: 8 * 24 * 3600,
      causa: 'SERVICIO_PUSH_NO_DISPONIBLE',
    });
    const { valores } = await metricas();
    expect(valores.cola_degradada).toBe(antes.cola_degradada + 1);
    expect(valores.pendientes).toBe(antes.pendientes + 1);
    // (4 recientes de unos 250 s + 1 de 691 200 s) / 5.
    expect(valores.cola_degradada_antiguedad_promedio_seconds).toBeGreaterThan(
      138_000,
    );
  });

  it('no produce tiempos negativos si el reloj de la entrega va atrasado', async () => {
    await notificacion({
      hace: 600,
      estado: 'ENTREGADA',
      entregadaTras: -600,
    });
    // Las dos anteriores (30 y 90 s) y esta, que cuenta como 0.
    expect(
      (await metricas()).valores.entregadas_permanencia_promedio_seconds,
    ).toBeCloseTo(40, 3);
  });

  it('promedia una entrega reciente aunque se creara hace más de una semana', async () => {
    const antes = (await metricas()).valores;
    const hora = 3600;
    await notificacion({
      hace: 8 * 24 * hora,
      estado: 'ENTREGADA',
      entregadaTras: 8 * 24 * hora - hora,
    });
    const { valores } = await metricas();
    // (30 + 90 + 0 + 687 600 s) / 4.
    expect(valores.entregadas_permanencia_promedio_seconds).toBeCloseTo(
      171_930,
      3,
    );
    // Creada fuera de las 24 h: no cambia la proporción de expiradas.
    expect(valores.expiradas_ratio).toBe(antes.expiradas_ratio);
  });
});
