import type { INestApplication } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { SesionesProgramadasPort } from '../../src/modules/seguimiento/application/ports/fuentes-adherencia.port';
import { SenalesRachaPort } from '../../src/modules/seguimiento/application/ports/senales-racha.port';
import { CalcularRachaUseCase } from '../../src/modules/seguimiento/application/use-cases/calcular-racha.use-case';
import { ProcesarRecalculoUseCase } from '../../src/modules/seguimiento/application/use-cases/procesar-recalculo.use-case';
import {
  diaColombia,
  moverDia,
} from '../../src/modules/seguimiento/domain/consumo/frecuencia-consumo.calculador';
import { SeguimientoModule } from '../../src/modules/seguimiento/seguimiento.module';
import { SessionCookieConfig } from '../../src/modules/usuarios/application/ports/session-cookie-config';
import { SessionTokenHasher } from '../../src/modules/usuarios/application/ports/session-token-hasher';

// Requiere un PostgreSQL local desechable con todas las migraciones aplicadas:
// RF59_TEST_DATABASE_URL=postgresql://…@127.0.0.1:5432/brisa_rf59_<nombre>
const urlPruebas = process.env.RF59_TEST_DATABASE_URL;
const conPostgres = urlPruebas ? describe : describe.skip;
const hoy = diaColombia(new Date());
const ruta = '/seguimiento/me/racha';
const fecha = (dia: string, hora = '12:00:00') =>
  new Date(`${dia}T${hora}-05:00`);
const dia = (atras: number) => moverDia(hoy, -atras);

conPostgres('RF-59 racha (PostgreSQL y HTTP)', () => {
  let prisma: PrismaService;
  let backend: PrismaService;
  let app: INestApplication;
  let api: string;
  const cronograma = randomUUID();
  const unidad = randomUUID();
  const flujo = randomUUID();
  const nodo = randomUUID();

  beforeAll(async () => {
    const url = new URL(urlPruebas!);
    if (
      url.hostname !== '127.0.0.1' ||
      !/^\/brisa_rf59_[a-z0-9_]+$/u.test(url.pathname)
    ) {
      throw new Error(
        'La integración RF-59 requiere PostgreSQL local desechable.',
      );
    }
    const previa = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = url.toString();
      prisma = new PrismaService();
      url.username = 'dev_backend';
      process.env.DATABASE_URL = url.toString();
      backend = new PrismaService();
    } finally {
      if (previa === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previa;
    }
    const modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        SeguimientoModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(backend)
      .overrideProvider(SesionesProgramadasPort)
      .useValue({
        obtener: () => Promise.resolve({ unidades: [], cierresChat: [] }),
      })
      .compile();
    app = modulo.createNestApplication();
    app.use(cookieParser());
    await app.listen(0, '127.0.0.1');
    api = await app.getUrl();
  }, 45_000);

  afterAll(async () => {
    await app?.close();
    await backend?.$disconnect();
    await prisma?.$disconnect();
  });

  async function crearActor(rol: 'ADMINISTRATIVO' | 'ESTUDIANTE') {
    const id = randomUUID();
    const token = randomUUID();
    const hasher = app.get(SessionTokenHasher);
    const tokenHash = await hasher.hash(token);
    const csrfHash = await hasher.hash(randomUUID());
    await prisma.$transaction([
      prisma.$executeRaw`
        INSERT INTO usuario.usuarios (id_usuario, correo_electronico, contrasena_hash, rol)
        VALUES (${id}::uuid, ${`${id}@example.invalid`}, ${tokenHash}, ${rol}::usuario.rol_enum)`,
      prisma.$executeRaw`
        INSERT INTO usuario.sesiones (id_usuario, token_hash, csrf_token_hash, alcance_sesion)
        VALUES (${id}::uuid, ${tokenHash}, ${csrfHash}, 'COMPLETA')`,
    ]);
    return {
      id,
      cookie: `${app.get(SessionCookieConfig).obtenerNombreCookie()}=${token}`,
    };
  }

  async function prepararPrograma(admin: string, estudiante: string) {
    const inicio = dia(9);
    await prisma.$transaction([
      prisma.$executeRaw`
        INSERT INTO cronograma.cronogramas (id_cronograma, nombre_cronograma, estado, fecha_activacion)
        VALUES (${cronograma}::uuid, 'RF-59 local', 'ACTIVO', ${fecha(inicio, '00:00:00')})`,
      prisma.$executeRaw`
        INSERT INTO cronograma.unidades_temporales (id_unidad_temporal, id_cronograma, nombre_unidad, orden_unidad, fecha_inicio, fecha_fin)
        VALUES (${unidad}::uuid, ${cronograma}::uuid, 'Semana 1', 1, ${inicio}::date, ${moverDia(hoy, 4)}::date)`,
      prisma.$executeRaw`
        INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
        VALUES (${estudiante}::uuid, ${cronograma}::uuid, ${fecha(inicio, '00:00:00')})`,
      prisma.$executeRaw`
        INSERT INTO usuario.linea_base (id_usuario, entidad_educativa, programa_academico,
          semestre_cursado, nivel_academico, ciudad, fecha_inicio_consumo, motivo_inicio_consumo, fecha_ultimo_consumo, frecuencia_consumo)
        VALUES (${estudiante}::uuid, 'Institución de prueba', 'Programa de prueba', 2, 'PREGRADO', 'Neiva',
          ${moverDia(hoy, -365)}::date, 'CURIOSIDAD', ${inicio}::date, 10)`,
      prisma.$executeRaw`INSERT INTO chat.tipo_nodo (nombre) VALUES ('PREGUNTA') ON CONFLICT (nombre) DO NOTHING`,
      prisma.$executeRaw`
        INSERT INTO chat.flujo_conversacion (id_flujo, nombre, modalidad, version, creado_por)
        VALUES (${flujo}::uuid, 'RF-59 local', 'GRUPAL', 1, ${admin}::uuid)`,
      prisma.$executeRaw`
        INSERT INTO chat.nodos (id_nodo, id_flujo, id_tipo_nodo, contenido, creado_por)
        SELECT ${nodo}::uuid, ${flujo}::uuid, id_tipo_nodo, '{"texto":"Prueba"}', ${admin}::uuid
        FROM chat.tipo_nodo WHERE nombre = 'PREGUNTA'`,
    ]);
  }

  /** Una sesión de chat ese día; con `valor` reporta FRECUENCIA_VAPEO, sin él solo interactúa. */
  async function sesion(usuario: string, dia: string, valor?: number) {
    const id = randomUUID();
    const interaccion = randomUUID();
    const capturada = fecha(dia);
    await prisma.$transaction([
      prisma.$executeRaw`
        INSERT INTO chat.sesiones (id_sesion, id_usuario, id_flujo_conversacional, version_arbol_utilizada,
          modalidad_activa, id_nodo_actual, fecha_inicio, fecha_ultima_interaccion)
        VALUES (${id}::uuid, ${usuario}::uuid, ${flujo}::uuid, 1, 'GRUPAL', ${nodo}::uuid, ${capturada}, ${capturada})`,
      prisma.$executeRaw`
        INSERT INTO chat.interacciones (id_interaccion, id_sesion, id_nodo, secuencia, timestamp_interaccion, fecha_creacion)
        VALUES (${interaccion}::uuid, ${id}::uuid, ${nodo}::uuid, 1, ${capturada}, ${capturada})`,
      prisma.$executeRaw`
        INSERT INTO seguimiento.sesiones_chat (id_sesion, id_usuario, tipo_sesion, estado_cierre, origen,
          modalidad, fecha_inicio, fecha_fin, id_unidad_temporal, estado_unidad, total_variables, id_unidad_flujo)
        VALUES (${id}::uuid, ${usuario}::uuid, 'REGULAR', 'COMPLETADA', 'CIERRE_SESION',
          'GRUPAL', ${capturada}, ${capturada}, ${unidad}::uuid, 'ASIGNADA', ${valor === undefined ? 0 : 1}, null)`,
    ]);
    if (valor !== undefined)
      await prisma.$executeRaw`
        INSERT INTO seguimiento.variables_sesion (id_interaccion, id_sesion, id_usuario, codigo_variable, valor, fuera_de_rango,
          timestamp_interaccion, fecha_creacion_origen, fecha_dia_local, estado_etiquetado, id_unidad_temporal, estado_unidad)
        VALUES (${interaccion}::uuid, ${id}::uuid, ${usuario}::uuid, 'FRECUENCIA_VAPEO', ${String(valor)}::jsonb,
          ${valor > 50}, ${capturada}, ${capturada}, ${dia}::date, 'PENDIENTE_PERFIL', ${unidad}::uuid, 'ASIGNADA')`;
    return id;
  }

  async function recalcular(usuario: string, origen: string) {
    await backend.$executeRaw`
      SELECT seguimiento.fn_encolar_recalculo(${usuario}::uuid, 'NUEVA_SESION_CHAT', ${origen}::uuid, interval '0 seconds')`;
    await prisma.$executeRaw`
      UPDATE seguimiento.cola_recalculo SET disponible_desde = now() WHERE id_usuario = ${usuario}::uuid AND estado = 'PENDIENTE'`;
    while (await app.get(ProcesarRecalculoUseCase).procesarSiguiente());
  }

  it('calcula la racha, emite la señal una vez, conserva el máximo y absorbe datos tardíos', async () => {
    const admin = await crearActor('ADMINISTRATIVO');
    const alumno = await crearActor('ESTUDIANTE');
    const otro = await crearActor('ESTUDIANTE');
    await prepararPrograma(admin.id, alumno.id);

    // Sin cálculo: 200 con el contrato vacío.
    const vacio = await request(api)
      .get(ruta)
      .set('Cookie', alumno.cookie)
      .expect(200);
    expect(vacio.body).toEqual({
      racha_activa: 0,
      estado_racha: 'SIN_RACHA',
      maximo_historico_racha: 0,
      fecha_ultimo_consumo: null,
      fecha_ultima_ruptura: null,
      causa_ultima_ruptura: null,
      estado_indicador: 'DESACTUALIZADO',
      fecha_ultimo_calculo: null,
    });

    // d-4..d-2 sin vapeo (racha 3) y d-1 de ausencia: la pausa vigente.
    await sesion(alumno.id, dia(4), 0);
    await sesion(alumno.id, dia(3), 0);
    const ultima = await sesion(alumno.id, dia(2), 0);
    await recalcular(alumno.id, ultima);

    const primera = await request(api)
      .get(ruta)
      .set('Cookie', alumno.cookie)
      .expect(200);
    expect(primera.headers['cache-control']).toBe('no-store');
    expect(primera.body).toMatchObject({
      racha_activa: 3,
      estado_racha: 'EN_PAUSA',
      maximo_historico_racha: 3,
      fecha_ultimo_consumo: null,
      fecha_ultima_ruptura: null,
      causa_ultima_ruptura: null,
      estado_indicador: 'ACTUALIZADO',
    });
    expect(
      typeof (primera.body as { fecha_ultimo_calculo: unknown })
        .fecha_ultimo_calculo,
    ).toBe('string');

    const senales = () =>
      app
        .get(SenalesRachaPort)
        .listarPendientes()
        .then((todas) => todas.filter((s) => s.id_usuario === alumno.id));
    const emitidas = await senales();
    expect(emitidas).toHaveLength(1);
    expect(emitidas[0]).toMatchObject({
      fecha_dia_ausencia: dia(1),
      racha_en_pausa: 3,
    });

    // Recalcular sin cambios no duplica la señal (misma serie).
    await recalcular(alumno.id, ultima);
    expect(await senales()).toHaveLength(1);

    // Dato tardío: una sesión en d-1 reclasifica la ausencia. La racha sigue
    // activa y la señal ya emitida no se retira.
    const tardia = await sesion(alumno.id, dia(1));
    await recalcular(alumno.id, tardia);
    const despues = await request(api)
      .get(ruta)
      .set('Cookie', alumno.cookie)
      .expect(200);
    expect(despues.body).toMatchObject({
      racha_activa: 3,
      estado_racha: 'ACTIVA',
      maximo_historico_racha: 3,
    });
    expect((await senales()).map((s) => s.fecha_dia_ausencia)).toEqual([
      dia(1),
    ]);

    // Un consumo reportado rompe la racha, pero el máximo se conserva.
    const consumo = await sesion(alumno.id, hoy, 4);
    await recalcular(alumno.id, consumo);
    const rota = await request(api)
      .get(ruta)
      .set('Cookie', alumno.cookie)
      .expect(200);
    expect(rota.body).toMatchObject({
      racha_activa: 0,
      estado_racha: 'SIN_RACHA',
      maximo_historico_racha: 3,
      fecha_ultimo_consumo: hoy,
      fecha_ultima_ruptura: hoy,
      causa_ultima_ruptura: 'CONSUMO',
    });

    // Cada cálculo queda trazado con la regla vigente (RF-80) y la anterior ya no lo está.
    await expect(prisma.$queryRaw`
      SELECT version_regla FROM seguimiento.rachas WHERE id_usuario = ${alumno.id}::uuid
    `).resolves.toEqual([{ version_regla: 'RF-59_v2.3' }]);
    await expect(prisma.$queryRaw`
      SELECT version_regla FROM seguimiento.reglas_calculo WHERE indicador = 'RACHA' AND vigente
    `).resolves.toEqual([{ version_regla: 'RF-59_v2.3' }]);

    // La BD impide bajar el máximo histórico.
    await expect(
      prisma.$executeRaw`
        UPDATE seguimiento.rachas SET maximo_historico_racha = 1 WHERE id_usuario = ${alumno.id}::uuid`,
    ).rejects.toThrow();

    // Aislamiento: otro estudiante no ve la racha ajena; roles y sesión.
    const ajena = await request(api)
      .get(ruta)
      .set('Cookie', otro.cookie)
      .expect(200);
    expect(ajena.body).toMatchObject({
      racha_activa: 0,
      maximo_historico_racha: 0,
    });
    await request(api).get(ruta).set('Cookie', admin.cookie).expect(403);
    await request(api).get(ruta).expect(401);
  }, 60_000);
  it('un dato tardío no genera una segunda señal para la misma pausa', async () => {
    // Usa el programa que dejó la prueba anterior.
    const alumno = await crearActor('ESTUDIANTE');
    await prisma.$executeRaw`
      INSERT INTO cronograma.cronogramas_usuario (id_usuario, id_cronograma, fecha_inicio_usuario)
      VALUES (${alumno.id}::uuid, ${cronograma}::uuid, ${fecha(dia(9), '00:00:00')})`;
    // Racha de 3 días y luego dos días sin actividad (d-3 y d-2).
    await sesion(alumno.id, dia(6), 0);
    await sesion(alumno.id, dia(5), 0);
    await sesion(alumno.id, dia(4), 0);
    const calcular = (atras: number) =>
      app
        .get(CalcularRachaUseCase)
        .calcular(alumno.id, ['RACHA'], fecha(dia(atras)));
    const senales = () =>
      app
        .get(SenalesRachaPort)
        .listarPendientes()
        .then((todas) =>
          todas
            .filter((s) => s.id_usuario === alumno.id)
            .map((s) => s.fecha_dia_ausencia),
        );

    // Con los días cerrados hasta d-3, la pausa abierta es la de d-3.
    await calcular(2);
    expect(await senales()).toEqual([dia(3)]);

    // Llega tarde una sesión de d-3: ahora d-2 sería el primer día de ausencia.
    await sesion(alumno.id, dia(3));
    await calcular(1);
    const [fila] = await prisma.$queryRaw<
      { estado_racha: string; racha_activa: number }[]
    >`SELECT estado_racha::text, racha_activa FROM seguimiento.rachas WHERE id_usuario = ${alumno.id}::uuid`;
    expect(fila).toEqual({ estado_racha: 'EN_PAUSA', racha_activa: 3 });
    // La señal de d-3 no se retira y la de d-2 no se duplica.
    expect(await senales()).toEqual([dia(3)]);
  }, 60_000);
});
