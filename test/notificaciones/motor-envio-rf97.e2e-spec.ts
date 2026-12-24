import { EnviosPushRepository } from '../../src/modules/notificaciones/domain/repositories/envios-push.repository';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { Client } from 'pg';
import { MotorEnvioNotificacionUseCase } from '../../src/modules/notificaciones/application/use-cases/motor-envio-notificacion.use-case';
import { ActualizarPreferenciaNotificacionesUseCase } from '../../src/modules/notificaciones/application/use-cases/actualizar-preferencia-notificaciones.use-case';
import { GamificacionModule } from '../../src/modules/gamificacion/gamificacion.module';
import { GraduacionSimbolicaPort } from '../../src/modules/gamificacion/application/ports/graduacion-simbolica.port';
import { SilenciarPorGraduacionUseCase } from '../../src/modules/notificaciones/application/use-cases/silenciar-por-graduacion.use-case';
import { ExcluirSilenciadosUseCase } from '../../src/modules/notificaciones/application/use-cases/excluir-silenciados.use-case';
import { SilencioNotificacionesRepository } from '../../src/modules/notificaciones/domain/repositories/silencio-notificaciones.repository';
import { SuscripcionesPushRepository } from '../../src/modules/notificaciones/domain/repositories/suscripciones-push.repository';
import { SimuladorEventoGraduacion } from '../support/simulador-evento-graduacion';
import { EnviarNotificacionPushUseCase } from '../../src/modules/notificaciones/application/use-cases/enviar-notificacion-push.use-case';
import { NotificacionesModule } from '../../src/modules/notificaciones/notificaciones.module';
import { ProcesarEnviosPendientesUseCase } from '../../src/modules/notificaciones/application/use-cases/procesar-envios-pendientes.use-case';
import { MotorEnvioRepository } from '../../src/modules/notificaciones/domain/repositories/motor-envio.repository';
import {
  WebPushPort,
  type MensajeWebPush,
  type ResultadoWebPush,
} from '../../src/modules/notificaciones/domain/ports/web-push.port';
import type { SolicitudMotorEnvio } from '../../src/modules/notificaciones/domain/motor-envio.types';
import { diaColombia } from '../../src/modules/notificaciones/domain/policies/motor-envio.policy';

const url = process.env.MOTOR_RF97_TEST_DATABASE_URL;
const urlApp = process.env.MOTOR_RF97_TEST_APP_DATABASE_URL;
const conBd = url ? describe : describe.skip;

conBd(
  'Motor RF-87/88/89/97: evento, historial y entrega Web Push con PostgreSQL',
  () => {
    jest.setTimeout(60_000);
    let db: Client;
    let modulo: TestingModule;
    let motor: MotorEnvioNotificacionUseCase;
    let repo: MotorEnvioRepository;
    let tecnico: ProcesarEnviosPendientesUseCase;
    let graduacion: SimuladorEventoGraduacion;
    let usuario: string;
    let autor: string;
    const anteriorUrl = process.env.DATABASE_URL;
    let respuesta: ResultadoWebPush = { tipo: 'ACEPTADA' };
    const mensajes: MensajeWebPush[] = [];
    const franjas = [
      {
        segmento: 'MANANA',
        hora_inicio: '00:00',
        hora_fin: '07:59',
        habilitada_dias_habiles: true,
        habilitada_fines_semana: true,
      },
      {
        segmento: 'TARDE',
        hora_inicio: '08:00',
        hora_fin: '15:59',
        habilitada_dias_habiles: true,
        habilitada_fines_semana: true,
      },
      {
        segmento: 'NOCHE',
        hora_inicio: '16:00',
        hora_fin: '23:59',
        habilitada_dias_habiles: true,
        habilitada_fines_semana: true,
      },
    ];

    function validar(urlDb: string) {
      const p = new URL(urlDb);
      if (p.hostname !== '127.0.0.1' || !p.pathname.startsWith('/brisa_motor_'))
        throw new Error('BD local exclusiva del motor requerida');
    }

    async function cuenta(rol: 'ESTUDIANTE' | 'ADMINISTRATIVO' = 'ESTUDIANTE') {
      const id = randomUUID();
      await db.query(
        `INSERT INTO usuario.usuarios(id_usuario,correo_electronico,contrasena_hash,rol,estado_registro,estado_cuenta,consentimiento_aceptado,registro_consumo_aceptado)
      VALUES($1,$2,'fixture',$3::usuario.rol_enum,'REGISTRO_COMPLETO','ACTIVA',true,true)`,
        [id, `${id}@example.invalid`, rol],
      );
      await db.query(
        'INSERT INTO notificaciones.suscripciones_push(id_usuario,endpoint,p256dh,auth) VALUES($1,$2,$3,$4)',
        [id, `https://fcm.googleapis.com/fcm/send/${id}`, 'fixture', 'fixture'],
      );
      return id;
    }

    async function parametro(tipo: string, valor: unknown) {
      await db.query(
        'UPDATE notificaciones.parametros_notificacion SET valor=$2::jsonb WHERE tipo=$1',
        [tipo, JSON.stringify(valor)],
      );
    }
    async function franjaCerrada() {
      const minutos =
        (Date.now() - diaColombia(new Date()).inicio.getTime()) / 60000;
      await parametro(
        'FRANJAS_HORARIAS',
        franjas.map((f, i) =>
          i === Math.floor(minutos / 480)
            ? {
                ...f,
                habilitada_dias_habiles: false,
                habilitada_fines_semana: false,
              }
            : f,
        ),
      );
    }

    beforeAll(async () => {
      validar(url!);
      validar(urlApp ?? url!);
      process.env.DATABASE_URL = urlApp ?? url;
      db = new Client({ connectionString: url });
      await db.connect();
      autor = await cuenta('ADMINISTRATIVO');
      // La migración de RF-84 no crea la semilla en una BD sin administrativos.
      await db.query(
        `INSERT INTO notificaciones.mensajes_notificacion(tipo,contenido,estado,momentos,validado_en,creado_por,actualizado_por)
      SELECT t::notificaciones.tipo_mensaje_enum,'Cada día cuenta.','ACTIVO',ARRAY['MANANA','TARDE','NOCHE','FIN_DE_SEMANA']::notificaciones.momento_entrega_enum[],now(),$1,$1
      FROM unnest(ARRAY['RECORDATORIO_USO','PREVENCION_RECAIDA','MOTIVACIONAL','ACOMPANAMIENTO_EMOCIONAL','RACHA_EN_PAUSA','CELEBRACION_LOGRO']) t`,
        [autor],
      );
      modulo = await Test.createTestingModule({
        imports: [
          EventEmitterModule.forRoot({ global: true }),
          NotificacionesModule,
          GamificacionModule,
        ],
      })
        .overrideProvider(WebPushPort)
        .useValue({
          disponible: () => true,
          enviar: (_suscripcion: unknown, mensaje: MensajeWebPush) => {
            mensajes.push(mensaje);
            return Promise.resolve(respuesta);
          },
        })
        .compile();
      await modulo.init();
      motor = modulo.get(MotorEnvioNotificacionUseCase);
      repo = modulo.get(MotorEnvioRepository);
      tecnico = modulo.get(ProcesarEnviosPendientesUseCase);
      graduacion = new SimuladorEventoGraduacion(
        modulo.get(GraduacionSimbolicaPort),
      );
    });
    beforeEach(async () => {
      usuario = await cuenta();
      mensajes.length = 0;
      respuesta = { tipo: 'ACEPTADA' };
      await parametro('LIMITE_DIARIO', { dias_habiles: 2, fines_semana: 3 });
      await parametro('INTERVALO_MINIMO', { horas: 3 });
      await parametro('FRANJAS_HORARIAS', franjas);
      await db.query(
        "UPDATE notificaciones.vigencias_mensaje SET horas=6 WHERE tipo='RECORDATORIO_USO'",
      );
    });
    afterAll(async () => {
      await modulo?.close();
      await db?.end();
      if (anteriorUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = anteriorUrl;
    });

    const evento = (
      extra: Partial<SolicitudMotorEnvio> = {},
    ): SolicitudMotorEnvio => ({
      id_usuario: usuario,
      tipo_mensaje: 'RECORDATORIO_USO',
      evento: 'INACTIVIDAD_DIARIA',
      id_evento: randomUUID(),
      destino: 'DIARIO',
      ocurrido_en: new Date(Date.now() - 5000).toISOString(),
      ...extra,
    });
    const historial = async (id: string) =>
      (
        await db.query<{
          estado_entrega: string;
          causa: string | null;
          texto: string;
          id_mensaje: string | null;
        }>(
          'SELECT estado_entrega,causa,texto,id_mensaje FROM notificaciones.historial WHERE id_notificacion=$1',
          [id],
        )
      ).rows[0];
    const lista = async (id: string) => {
      await db.query(
        "UPDATE notificaciones.motor_envios SET proximo_intento_en=now()-interval '1 second' WHERE id_notificacion=$1",
        [id],
      );
      await db.query(
        "UPDATE notificaciones.envios_push SET proximo_intento_en=now()-interval '1 second' WHERE id_notificacion=$1 AND estado='PENDIENTE'",
        [id],
      );
    };
    const entregaPrevia = async (fecha: Date) => {
      const id = randomUUID();
      await db.query(
        `INSERT INTO notificaciones.historial(id_notificacion,id_usuario,rol_destinatario,tipo_mensaje,texto,evento,id_evento,estado_entrega)
      VALUES($1,$2,'ESTUDIANTE','RECORDATORIO_USO','Entrega anterior','INACTIVIDAD_DIARIA',$3,'PENDIENTE')`,
        [id, usuario, randomUUID()],
      );
      await db.query(
        "UPDATE notificaciones.historial SET estado_entrega='ENTREGADA',entregado_en=$2 WHERE id_notificacion=$1",
        [id, fecha],
      );
    };

    it('envía el payload de RF-94, registra el mensaje elegido de RF-90 y deduplica el mismo evento', async () => {
      const e = evento();
      const resultado = await motor.execute(e);
      expect(resultado).toMatchObject({
        estado_entrega: 'ENTREGADA',
        causa: null,
      });
      expect(await motor.execute(e)).toEqual(resultado);
      expect(mensajes).toHaveLength(1);
      const h = await historial(resultado.id_notificacion);
      expect(h.id_mensaje).not.toBeNull();
      expect(h.texto).not.toBe('');
      const payload = JSON.parse(mensajes[0].cuerpo) as Record<string, unknown>;
      expect(payload).toEqual({
        id_notificacion: resultado.id_notificacion,
        titulo: 'Brisa',
        cuerpo: h.texto,
        destino: 'DIARIO',
      });
      expect(mensajes[0].ttlSegundos).toBeLessThanOrEqual(21600);
      await expect(
        db.query(
          "UPDATE notificaciones.historial SET texto='Otro' WHERE id_notificacion=$1",
          [resultado.id_notificacion],
        ),
      ).rejects.toMatchObject({ code: 'NT409' });
      if (process.env.MOTOR_RF97_PUSH_EVIDENCE_FILE)
        writeFileSync(
          process.env.MOTOR_RF97_PUSH_EVIDENCE_FILE,
          JSON.stringify(payload),
        );
    });

    it('respeta el cupo diario y registra LIMITE_DIARIO sin entregar', async () => {
      await parametro('LIMITE_DIARIO', { dias_habiles: 1, fines_semana: 1 });
      await entregaPrevia(new Date());
      const r = await motor.execute(evento());
      expect(r).toMatchObject({
        estado_entrega: 'NO_ENVIADA',
        causa: 'LIMITE_DIARIO',
      });
      expect(await historial(r.id_notificacion)).toMatchObject({
        id_mensaje: null,
        texto: '',
      });
      expect(mensajes).toHaveLength(0);
    });

    it('aplaza el intervalo y reevalúa el parámetro vigente al procesar', async () => {
      await parametro('INTERVALO_MINIMO', { horas: 12 });
      await entregaPrevia(new Date(Date.now() - 4 * 3600000));
      const r = await motor.execute(
        evento({ tipo_mensaje: 'MOTIVACIONAL', evento: 'LOGRO_CONDUCTUAL' }),
      );
      expect(r).toMatchObject({
        estado_entrega: 'PENDIENTE',
        causa: 'INTERVALO_MINIMO',
      });
      expect(mensajes).toHaveLength(0);
      await parametro('INTERVALO_MINIMO', { horas: 3 });
      await lista(r.id_notificacion);
      await motor.procesarPendientes();
      expect(await historial(r.id_notificacion)).toMatchObject({
        estado_entrega: 'ENTREGADA',
        causa: null,
      });
      expect(mensajes).toHaveLength(1);
    });

    it('fuera de franja queda pendiente y se entrega cuando vuelve a existir franja habilitada', async () => {
      await franjaCerrada();
      const r = await motor.execute(evento());
      expect(r).toMatchObject({
        estado_entrega: 'PENDIENTE',
        causa: 'FRANJA_HORARIA',
      });
      expect(mensajes).toHaveLength(0);
      await parametro('FRANJAS_HORARIAS', franjas);
      await lista(r.id_notificacion);
      await motor.procesarPendientes();
      expect(await historial(r.id_notificacion)).toMatchObject({
        estado_entrega: 'ENTREGADA',
      });
      expect(mensajes).toHaveLength(1);
    });

    it('expira desde el evento de origen y consulta el TTL configurable para nuevas solicitudes', async () => {
      const r = await motor.execute(
        evento({
          ocurrido_en: new Date(Date.now() - 7 * 3600000).toISOString(),
        }),
      );
      expect(r).toMatchObject({
        estado_entrega: 'EXPIRADA',
        causa: 'TTL_SUPERADO',
      });
      await db.query(
        "UPDATE notificaciones.vigencias_mensaje SET horas=1 WHERE tipo='RECORDATORIO_USO'",
      );
      const corta = await motor.execute(
        evento({
          ocurrido_en: new Date(Date.now() - 2 * 3600000).toISOString(),
        }),
      );
      expect(corta).toMatchObject({
        estado_entrega: 'EXPIRADA',
        causa: 'TTL_SUPERADO',
      });
      expect(mensajes).toHaveLength(0);
    });

    it('un fallo transitorio reserva cupo, el worker técnico no lo salta y el motor reintenta con las reglas', async () => {
      await parametro('LIMITE_DIARIO', { dias_habiles: 1, fines_semana: 1 });
      respuesta = { tipo: 'TRANSITORIO', detalle: 'HTTP_503' };
      const r = await motor.execute(evento());
      expect(r).toMatchObject({
        estado_entrega: 'PENDIENTE',
        causa: 'SERVICIO_PUSH_NO_DISPONIBLE',
      });
      expect(mensajes).toHaveLength(1);
      const r2 = await motor.execute(evento());
      expect(r2).toMatchObject({
        estado_entrega: 'NO_ENVIADA',
        causa: 'LIMITE_DIARIO',
      });
      await lista(r.id_notificacion);
      respuesta = { tipo: 'ACEPTADA' };
      await tecnico.execute();
      expect(mensajes).toHaveLength(1);
      await franjaCerrada();
      await motor.procesarPendientes();
      expect(mensajes).toHaveLength(1);
      expect(await historial(r.id_notificacion)).toMatchObject({
        estado_entrega: 'PENDIENTE',
        causa: 'FRANJA_HORARIA',
      });
      await parametro('FRANJAS_HORARIAS', franjas);
      await lista(r.id_notificacion);
      await motor.procesarPendientes();
      expect(await historial(r.id_notificacion)).toMatchObject({
        estado_entrega: 'ENTREGADA',
      });
      expect(mensajes).toHaveLength(2);
    });

    it('prioriza prevención de recaída cuando ambas solicitudes compiten por el último cupo', async () => {
      await parametro('LIMITE_DIARIO', { dias_habiles: 1, fines_semana: 1 });
      const token = randomUUID();
      expect(await repo.reclamarUsuario(usuario, token)).toBe(true);
      const baja = await motor.execute(evento());
      const alta = await motor.execute(
        evento({
          tipo_mensaje: 'PREVENCION_RECAIDA',
          evento: 'CRAVING_ELEVADO',
        }),
      );
      expect(mensajes).toHaveLength(0);
      await repo.liberarUsuario(usuario, token);
      await motor.procesarPendientes();
      await motor.procesarPendientes();
      expect(await historial(alta.id_notificacion)).toMatchObject({
        estado_entrega: 'ENTREGADA',
      });
      expect(await historial(baja.id_notificacion)).toMatchObject({
        estado_entrega: 'NO_ENVIADA',
        causa: 'LIMITE_DIARIO',
      });
      expect(mensajes).toHaveLength(1);
      expect(mensajes[0].urgencia).toBe('high');
    });

    it('suspende la entrega durante SOS y reevalúa al cerrar la intervención', async () => {
      const flujo = randomUUID();
      const nodo = randomUUID();
      const sesion = randomUUID();
      const intervencion = randomUUID();
      await db.query(
        "INSERT INTO chat.tipo_nodo(nombre) VALUES('MENSAJE') ON CONFLICT(nombre) DO NOTHING",
      );
      const { rows: versiones } = await db.query<{ version: number }>(
        "INSERT INTO chat.flujo_conversacion(id_flujo,nombre,modalidad,version,creado_por) SELECT $1,'RF97 fixture','SOS',COALESCE(MAX(version),0)+1,$2 FROM chat.flujo_conversacion WHERE modalidad='SOS' RETURNING version",
        [flujo, autor],
      );
      await db.query(
        `INSERT INTO chat.nodos(id_nodo,id_flujo,id_tipo_nodo,contenido,creado_por,es_nodo_inicial,orden)
        SELECT $1,$2,id_tipo_nodo,'{"texto":"Hola"}'::jsonb,$3,true,1 FROM chat.tipo_nodo WHERE nombre='MENSAJE'`,
        [nodo, flujo, autor],
      );
      await db.query(
        `INSERT INTO chat.sesiones(id_sesion,id_usuario,id_flujo_conversacional,version_arbol_utilizada,modalidad_activa,id_nodo_actual,fecha_inicio,fecha_ultima_interaccion)
        VALUES($1,$2,$3,$5,'SOS',$4,now(),now())`,
        [sesion, usuario, flujo, nodo, versiones[0].version],
      );
      await db.query(
        "INSERT INTO chat.estado_sesiones(id_sesion,estado_actual) VALUES($1,'ACTIVA')",
        [sesion],
      );
      await db.query(
        "INSERT INTO chat.intervenciones_sos(id_intervencion,id_usuario,id_sesion_sos,estado_sesion_anterior) VALUES($1,$2,$3,'NINGUNA')",
        [intervencion, usuario, sesion],
      );
      const r = await motor.execute(evento());
      expect(r).toMatchObject({
        estado_entrega: 'PENDIENTE',
        causa: 'SOS_ACTIVO',
      });
      expect(mensajes).toHaveLength(0);
      await db.query(
        "SELECT chat.fn_cerrar_intervencion_sos($1,'INCOMPLETA')",
        [intervencion],
      );
      await lista(r.id_notificacion);
      await motor.procesarPendientes();
      expect(await historial(r.id_notificacion)).toMatchObject({
        estado_entrega: 'ENTREGADA',
      });
      expect(mensajes).toHaveLength(1);
    });

    it('respeta el opt-out, cancela lo pendiente y no lo recupera al reactivar', async () => {
      const preferencia = modulo.get(
        ActualizarPreferenciaNotificacionesUseCase,
      );
      await franjaCerrada();
      const r = await motor.execute(evento());
      expect(r.estado_entrega).toBe('PENDIENTE');
      await preferencia.execute(usuario, false);
      expect(await historial(r.id_notificacion)).toMatchObject({
        estado_entrega: 'CANCELADA',
      });
      expect(await motor.execute(evento())).toMatchObject({
        estado_entrega: 'NO_ENVIADA',
        causa: 'OPT_OUT_ACTIVO',
      });
      await preferencia.execute(usuario, true);
      await parametro('FRANJAS_HORARIAS', franjas);
      await lista(r.id_notificacion);
      await motor.procesarPendientes();
      expect(mensajes).toHaveLength(0);
    });

    it('expira un reintento técnico pendiente sin hacer otra llamada push', async () => {
      respuesta = { tipo: 'TRANSITORIO', detalle: 'HTTP_503' };
      const r = await motor.execute(evento());
      expect(r.estado_entrega).toBe('PENDIENTE');
      expect(mensajes).toHaveLength(1);
      await db.query(
        "UPDATE notificaciones.motor_envios SET expira_en=now()-interval '1 second' WHERE id_notificacion=$1",
        [r.id_notificacion],
      );
      await lista(r.id_notificacion);
      respuesta = { tipo: 'ACEPTADA' };
      await motor.procesarPendientes();
      expect(await historial(r.id_notificacion)).toMatchObject({
        estado_entrega: 'EXPIRADA',
        causa: 'TTL_SUPERADO',
      });
      const resultado = await repo.envio(r.id_notificacion);
      expect(resultado?.estado).toBe('EXPIRADA');
      expect(mensajes).toHaveLength(1);
    });

    it('registra que no hay mensaje elegible sin efectuar la entrega', async () => {
      const { rows } = await db.query<{ id_mensaje: string }>(
        "UPDATE notificaciones.mensajes_notificacion SET estado='INACTIVO' WHERE tipo='RECORDATORIO_USO' AND estado='ACTIVO' RETURNING id_mensaje",
      );
      try {
        const r = await motor.execute(evento());
        expect(r).toMatchObject({
          estado_entrega: 'NO_ENVIADA',
          causa: 'SIN_MENSAJE_DISPONIBLE',
        });
        expect(mensajes).toHaveLength(0);
      } finally {
        await db.query(
          "UPDATE notificaciones.mensajes_notificacion SET estado='ACTIVO' WHERE id_mensaje=ANY($1::uuid[])",
          [rows.map((row) => row.id_mensaje)],
        );
      }
    });

    it('varios procesos y eventos simultáneos no superan el cupo ni duplican una entrega', async () => {
      await parametro('LIMITE_DIARIO', { dias_habiles: 1, fines_semana: 1 });
      const e = evento();
      const resultados = await Promise.all([
        motor.execute(e),
        motor.execute(e),
        motor.execute(evento()),
        motor.execute(evento()),
      ]);
      expect(resultados[0].id_notificacion).toBe(resultados[1].id_notificacion);
      for (let i = 0; i < 3; i++)
        await Promise.all([
          motor.procesarPendientes(),
          motor.procesarPendientes(),
        ]);
      expect(mensajes).toHaveLength(1);
      const { rows } = await db.query<{ total: number }>(
        "SELECT count(*)::int total FROM notificaciones.historial WHERE id_usuario=$1 AND estado_entrega='ENTREGADA'",
        [usuario],
      );
      expect(rows[0].total).toBe(1);
    });

    it('graduación cancela lo pendiente aunque aún no haya llegado su fecha de reintento', async () => {
      await franjaCerrada();
      const r = await motor.execute(evento());
      expect(r.estado_entrega).toBe('PENDIENTE');
      await db.query(
        "INSERT INTO gamificacion.perfil_narrativo(id_usuario,estado,fecha_graduacion) VALUES($1,'GRADUADO',now())",
        [usuario],
      );
      await motor.procesarPendientes();
      expect(await historial(r.id_notificacion)).toMatchObject({
        estado_entrega: 'CANCELADA',
        causa: 'GRADUACION_SIMBOLICA',
      });
      expect(await motor.execute(evento())).toMatchObject({
        estado_entrega: 'NO_ENVIADA',
        causa: 'GRADUACION_SIMBOLICA',
      });
      expect(mensajes).toHaveLength(0);
    });

    it('el equipo de psicología no se procesa por este motor y RF-94 conserva su canal independiente', async () => {
      const admin = await cuenta('ADMINISTRATIVO');
      await franjaCerrada();
      await expect(
        motor.execute(evento({ id_usuario: admin })),
      ).rejects.toThrow();
      const directo = modulo.get(EnviarNotificacionPushUseCase);
      await expect(
        directo.execute({
          idUsuario: admin,
          idNotificacion: randomUUID(),
          ttlSegundos: 60,
          payload: {
            cuerpo: 'Un estudiante completó su registro.',
            destino: 'PARTICIPANTES',
          },
        }),
      ).resolves.toMatchObject({ estado: 'ENTREGADA' });
      expect(mensajes).toHaveLength(1);
    });

    it('RF-171: M06 silencia una sola vez, cancela historial y cola, conserva entregas y excluye los ciclos', async () => {
      await entregaPrevia(new Date());
      await franjaCerrada();
      const pendiente = await motor.execute(evento());
      expect(pendiente.estado_entrega).toBe('PENDIENTE');
      const directo = modulo.get(EnviarNotificacionPushUseCase);
      respuesta = { tipo: 'TRANSITORIO', detalle: 'HTTP_503' };
      const idTecnico = randomUUID();
      await directo.execute({
        idUsuario: usuario,
        idNotificacion: idTecnico,
        ttlSegundos: 3600,
        payload: { cuerpo: 'Brisa te acompaña.', destino: 'DIARIO' },
      });
      expect(mensajes).toHaveLength(1);
      const e = graduacion.crear(usuario);
      const resultados = await Promise.all([
        graduacion.emitir(e),
        graduacion.emitir(e),
        graduacion.emitir(e),
      ]);
      expect(resultados).toEqual(
        Array(3).fill({ silenciado: true, canceladas: 2 }),
      );
      expect(await historial(pendiente.id_notificacion)).toMatchObject({
        estado_entrega: 'CANCELADA',
        causa: 'GRADUACION_SIMBOLICA',
      });
      expect(await repo.envio(idTecnico)).toMatchObject({
        estado: 'CANCELADA',
        causa: 'GRADUACION_SIMBOLICA',
      });
      const { rows } = await db.query<{ total: number }>(
        "SELECT count(*)::int total FROM notificaciones.historial WHERE id_usuario=$1 AND estado_entrega='ENTREGADA'",
        [usuario],
      );
      expect(rows[0].total).toBe(1);
      const otro = await cuenta();
      const elegibles = modulo.get(ExcluirSilenciadosUseCase);
      expect(await elegibles.execute([usuario, otro])).toEqual([otro]);
      expect(await elegibles.execute([usuario])).toEqual([]);
      const previo = await db.query<{ total: number }>(
        'SELECT count(*)::int total FROM notificaciones.historial WHERE id_usuario=$1',
        [usuario],
      );
      expect(await motor.executeProgramado(evento())).toBeNull();
      expect(
        await motor.executeProgramado(
          evento({
            tipo_mensaje: 'ACOMPANAMIENTO_EMOCIONAL',
            evento: 'INICIO_UNIDAD_TEMPORAL',
          }),
        ),
      ).toBeNull();
      const posterior = await db.query<{ total: number }>(
        'SELECT count(*)::int total FROM notificaciones.historial WHERE id_usuario=$1',
        [usuario],
      );
      expect(posterior.rows[0].total).toBe(previo.rows[0].total);
      await expect(
        graduacion.emitir({ ...e, id_usuario: otro }),
      ).rejects.toMatchObject({ codigo: 'EVENTO_GRADUACION_AJENO' });
      expect(await elegibles.execute([otro])).toEqual([otro]);
      const preferencia = modulo.get(
        ActualizarPreferenciaNotificacionesUseCase,
      );
      await preferencia.execute(usuario, false);
      await preferencia.execute(usuario, true);
      respuesta = { tipo: 'ACEPTADA' };
      await parametro('FRANJAS_HORARIAS', franjas);
      await lista(pendiente.id_notificacion);
      await lista(idTecnico);
      await motor.procesarPendientes();
      await tecnico.execute();
      expect(
        await motor.execute(
          evento({
            tipo_mensaje: 'CELEBRACION_LOGRO',
            evento: 'CELEBRACION_NARRATIVA',
          }),
        ),
      ).toMatchObject({
        estado_entrega: 'NO_ENVIADA',
        causa: 'GRADUACION_SIMBOLICA',
      });
      expect(
        await directo.execute({
          idUsuario: usuario,
          idNotificacion: randomUUID(),
          ttlSegundos: 3600,
          payload: { cuerpo: 'Brisa te acompaña.', destino: 'CHAT' },
        }),
      ).toMatchObject({ estado: 'CANCELADA', causa: 'GRADUACION_SIMBOLICA' });
      expect(mensajes).toHaveLength(1);
      const marca = await db.query<{ total: number }>(
        'SELECT count(*)::int total FROM notificaciones.usuarios_silenciados WHERE id_usuario=$1',
        [usuario],
      );
      expect(marca.rows[0].total).toBe(1);
    });

    it('RF-171: rechaza origen ajeno y usuario inexistente sin crear una marca', async () => {
      const e = graduacion.crear(usuario);
      const caso = modulo.get(SilenciarPorGraduacionUseCase);
      await expect(caso.execute(e, 'M06')).rejects.toMatchObject({
        tipo: 'PROHIBIDO',
        codigo: 'ORIGEN_GRADUACION_NO_AUTORIZADO',
      });
      await expect(
        graduacion.emitir(graduacion.crear(randomUUID())),
      ).rejects.toMatchObject({
        tipo: 'NO_ENCONTRADO',
        codigo: 'USUARIO_NO_ENCONTRADO',
      });
      expect(
        await modulo.get(ExcluirSilenciadosUseCase).execute([usuario]),
      ).toEqual([usuario]);
    });

    it('RF-171: confirma la marca antes de cancelar y recupera una cancelación fallida al repetir el evento', async () => {
      await franjaCerrada();
      const pendiente = await motor.execute(evento());
      const silencio = modulo.get(SilencioNotificacionesRepository);
      const fallo = jest
        .spyOn(silencio, 'cancelarPendientes')
        .mockRejectedValueOnce(new Error('Fallo simulado de cancelación'));
      const e = graduacion.crear(usuario);
      try {
        await expect(graduacion.emitir(e)).rejects.toThrow('Fallo simulado');
        expect(await silencio.silenciados([usuario])).toEqual(
          new Set([usuario]),
        );
        expect(await historial(pendiente.id_notificacion)).toMatchObject({
          estado_entrega: 'PENDIENTE',
        });
        const directo = modulo.get(EnviarNotificacionPushUseCase);
        expect(
          await directo.execute({
            idUsuario: usuario,
            idNotificacion: randomUUID(),
            ttlSegundos: 3600,
            payload: { cuerpo: 'Cuenta con Brisa.', destino: 'CHAT' },
          }),
        ).toMatchObject({ estado: 'CANCELADA', causa: 'GRADUACION_SIMBOLICA' });
        expect(mensajes).toHaveLength(0);
        expect(await graduacion.emitir(e)).toEqual({
          silenciado: true,
          canceladas: 1,
        });
        expect(await historial(pendiente.id_notificacion)).toMatchObject({
          estado_entrega: 'CANCELADA',
          causa: 'GRADUACION_SIMBOLICA',
        });
      } finally {
        fallo.mockRestore();
      }
    });

    it('RF-171: una entrega reclamada antes de graduación se detiene si el proveedor todavía no fue llamado', async () => {
      const suscripciones = modulo.get(SuscripcionesPushRepository);
      const dispositivos = await suscripciones.listarDeUsuario(usuario);
      let liberar!: () => void;
      let preparada!: () => void;
      const espera = new Promise<void>((resolve) => {
        liberar = resolve;
      });
      const listaDispositivos = new Promise<void>((resolve) => {
        preparada = resolve;
      });
      const pausa = jest
        .spyOn(suscripciones, 'listarDeUsuario')
        .mockImplementationOnce(async () => {
          preparada();
          await espera;
          return dispositivos;
        });
      const directo = modulo.get(EnviarNotificacionPushUseCase);
      const idNotificacion = randomUUID();
      const envio = directo.execute({
        idUsuario: usuario,
        idNotificacion,
        ttlSegundos: 3600,
        payload: { cuerpo: 'Cuenta con Brisa.', destino: 'CHAT' },
      });
      try {
        await listaDispositivos;
        expect(await graduacion.emitir(graduacion.crear(usuario))).toEqual({
          silenciado: true,
          canceladas: 1,
        });
      } finally {
        liberar();
        pausa.mockRestore();
      }
      expect(await envio).toMatchObject({
        estado: 'CANCELADA',
        causa: 'GRADUACION_SIMBOLICA',
      });
      expect(mensajes).toHaveLength(0);
    });

    it('RF-171: una generación programada concurrente con la marca omite el historial', async () => {
      const horas = await repo.vigenciaHoras('RECORDATORIO_USO');
      let liberar!: () => void;
      let leido!: () => void;
      const espera = new Promise<void>((resolve) => {
        liberar = resolve;
      });
      const generando = new Promise<void>((resolve) => {
        leido = resolve;
      });
      const pausa = jest
        .spyOn(repo, 'vigenciaHoras')
        .mockImplementationOnce(async () => {
          leido();
          await espera;
          return horas;
        });
      const intento = motor.executeProgramado(evento());
      try {
        await generando;
        expect(await graduacion.emitir(graduacion.crear(usuario))).toEqual({
          silenciado: true,
          canceladas: 0,
        });
      } finally {
        liberar();
        pausa.mockRestore();
      }
      expect(await intento).toBeNull();
      const { rows } = await db.query<{ total: number }>(
        'SELECT count(*)::int total FROM notificaciones.historial WHERE id_usuario=$1',
        [usuario],
      );
      expect(rows[0].total).toBe(0);
      expect(mensajes).toHaveLength(0);
    });

    it('RF-171: una entrega ya iniciada termina antes de confirmar la graduación y conserva su resultado', async () => {
      let liberar!: () => void;
      let comenzado!: () => void;
      const espera = new Promise<void>((resolve) => {
        liberar = resolve;
      });
      const llamado = new Promise<void>((resolve) => {
        comenzado = resolve;
      });
      const proveedor = modulo.get(WebPushPort);
      const demora = jest
        .spyOn(proveedor, 'enviar')
        .mockImplementationOnce(async (_s, mensaje) => {
          mensajes.push(mensaje);
          comenzado();
          await espera;
          return { tipo: 'ACEPTADA' };
        });
      const envio = motor.execute(evento());
      let marca: ReturnType<SimuladorEventoGraduacion['emitir']> | undefined;
      try {
        await llamado;
        marca = graduacion.emitir(graduacion.crear(usuario));
        expect(
          await Promise.race([
            marca.then(() => true),
            new Promise<boolean>((resolve) =>
              setTimeout(() => resolve(false), 50),
            ),
          ]),
        ).toBe(false);
      } finally {
        liberar();
        demora.mockRestore();
      }
      const resultado = await envio;
      expect(await marca).toEqual({ silenciado: true, canceladas: 0 });
      expect(await historial(resultado.id_notificacion)).toMatchObject({
        estado_entrega: 'ENTREGADA',
      });
      expect(await motor.executeProgramado(evento())).toBeNull();
      expect(mensajes).toHaveLength(1);
    });
    it('Regresión: RF-96 protege si la preferencia cambia durante la preparación de la entrega', async () => {
      const suscripciones = modulo.get(SuscripcionesPushRepository);
      const dispositivos = await suscripciones.listarDeUsuario(usuario);
      const preferencia = modulo.get(
        ActualizarPreferenciaNotificacionesUseCase,
      );
      const pausa = jest
        .spyOn(suscripciones, 'listarDeUsuario')
        .mockImplementationOnce(async () => {
          await preferencia.execute(usuario, false);
          return dispositivos;
        });
      try {
        const r = await motor.execute(evento());
        expect(r.estado_entrega).toBe('CANCELADA');
        expect(mensajes).toHaveLength(0);
      } finally {
        pausa.mockRestore();
      }
    });

    it('Regresión: RF-89 protege si la franja se deshabilita durante la preparación de la entrega', async () => {
      const suscripciones = modulo.get(SuscripcionesPushRepository);
      const dispositivos = await suscripciones.listarDeUsuario(usuario);
      const pausa = jest
        .spyOn(suscripciones, 'listarDeUsuario')
        .mockImplementationOnce(async () => {
          await franjaCerrada();
          return dispositivos;
        });
      try {
        const r = await motor.execute(evento());
        expect(mensajes).toHaveLength(0);
      } finally {
        pausa.mockRestore();
      }
    });

    it('Regresión: RF-90 evita entregar un mensaje desactivado antes de un reintento técnico', async () => {
      respuesta = { tipo: 'TRANSITORIO', detalle: 'HTTP_503' };
      const e = evento();
      const inicial = await motor.execute(e);
      expect(inicial.estado_entrega).toBe('PENDIENTE');
      const anterior = await historial(inicial.id_notificacion);
      expect(anterior.id_mensaje).not.toBeNull();
      await db.query(
        "UPDATE notificaciones.mensajes_notificacion SET estado='INACTIVO' WHERE id_mensaje=$1",
        [anterior.id_mensaje],
      );
      try {
        respuesta = { tipo: 'ACEPTADA' };
        await lista(inicial.id_notificacion);
        const final = await motor.execute(e);
        const ultimo = await historial(final.id_notificacion);
        expect(final.estado_entrega).toBe('NO_ENVIADA');
        expect(ultimo.id_mensaje).toBe(anterior.id_mensaje);
        expect(mensajes).toHaveLength(1);
      } finally {
        await db.query(
          "UPDATE notificaciones.mensajes_notificacion SET estado='ACTIVO' WHERE id_mensaje=$1",
          [anterior.id_mensaje],
        );
      }
    });

    it('Regresión: RF-88 conserva intervalo si un trabajador queda suspendido hasta perder su reserva', async () => {
      await parametro('LIMITE_DIARIO', { dias_habiles: 2, fines_semana: 2 });
      const suscripciones = modulo.get(SuscripcionesPushRepository);
      const dispositivos = await suscripciones.listarDeUsuario(usuario);
      let liberar!: () => void;
      let listo!: () => void;
      const espera = new Promise<void>((r) => {
        liberar = r;
      });
      const preparado = new Promise<void>((r) => {
        listo = r;
      });
      const pausa = jest
        .spyOn(suscripciones, 'listarDeUsuario')
        .mockImplementationOnce(async () => {
          listo();
          await espera;
          return dispositivos;
        });
      const primero = motor.execute(evento());

      try {
        await preparado;
        // Emula la caída/suspensión de cinco minutos de un worker antes del envío.
        await db.query(
          "UPDATE notificaciones.motor_reclamos SET hasta=now()-interval '1 second' WHERE id_usuario=$1",
          [usuario],
        );
        await motor.execute(
          evento({
            tipo_mensaje: 'PREVENCION_RECAIDA',
            evento: 'CRAVING_ELEVADO',
          }),
        );
      } finally {
        liberar();
        pausa.mockRestore();
      }
      await primero;
      expect(mensajes.length).toBeLessThanOrEqual(1);
    });

    it('Regresión: RF-97 no duplica una entrega aceptada si falla la escritura del resultado', async () => {
      const e = evento();
      await db.query(
        `CREATE FUNCTION notificaciones.fn_auditoria_fallo_entrega() RETURNS trigger LANGUAGE plpgsql AS $auditoria$ BEGIN RAISE EXCEPTION 'Fallo simulado al persistir el resultado'; END $auditoria$`,
      );
      await db.query(
        `CREATE TRIGGER tr_auditoria_fallo_entrega BEFORE UPDATE ON notificaciones.envios_push FOR EACH ROW WHEN (NEW.id_usuario='${usuario}'::uuid AND NEW.estado='ENTREGADA') EXECUTE FUNCTION notificaciones.fn_auditoria_fallo_entrega()`,
      );
      let id: string;
      try {
        const r = await motor.execute(e);
        id = r.id_notificacion;
        expect(r.estado_entrega).toBe('PENDIENTE');
        expect(mensajes).toHaveLength(1);
      } finally {
        await db.query(
          'DROP TRIGGER tr_auditoria_fallo_entrega ON notificaciones.envios_push',
        );
        await db.query(
          'DROP FUNCTION notificaciones.fn_auditoria_fallo_entrega()',
        );
      }
      await db.query(
        "UPDATE notificaciones.envios_push SET proximo_intento_en=now()-interval '6 minutes' WHERE id_notificacion=$1",
        [id!],
      );
      await lista(id!);
      const final = await motor.execute(e);
      expect(final.estado_entrega).toBe('FALLIDA');
      expect(mensajes).toHaveLength(1);
    });

    it('Regresión: RF-97 conserva la expiración absoluta si la creación técnica se retrasa', async () => {
      const repositorio = modulo.get(EnviosPushRepository);
      const crear = repositorio.crear.bind(
        repositorio,
      ) as EnviosPushRepository['crear'];
      const expira = Date.now() + 15000;
      const origen = new Date(expira - 6 * 3600000);
      let invocado = false;
      const demora = jest
        .spyOn(repositorio, 'crear')
        .mockImplementationOnce(async (datos) => {
          invocado = true;
          await new Promise<void>((resolve) =>
            setTimeout(resolve, Math.max(0, expira - Date.now()) + 1000),
          );
          return crear(datos);
        });
      try {
        const r = await motor.execute(
          evento({ ocurrido_en: origen.toISOString() }),
        );
        expect(invocado).toBe(true);
        expect(r.estado_entrega).toBe('EXPIRADA');
        expect(mensajes).toHaveLength(0);
      } finally {
        demora.mockRestore();
      }
    });

    it('Regresión: RF-87 respeta un nuevo límite diario antes de enviar', async () => {
      await parametro('LIMITE_DIARIO', { dias_habiles: 2, fines_semana: 2 });
      respuesta = { tipo: 'TRANSITORIO', detalle: 'HTTP_503' };
      const pendiente = await motor.execute(evento());
      expect(pendiente.estado_entrega).toBe('PENDIENTE');
      respuesta = { tipo: 'ACEPTADA' };
      const suscripciones = modulo.get(SuscripcionesPushRepository);
      const dispositivos = await suscripciones.listarDeUsuario(usuario);
      const pausa = jest
        .spyOn(suscripciones, 'listarDeUsuario')
        .mockImplementationOnce(async () => {
          await parametro('LIMITE_DIARIO', {
            dias_habiles: 1,
            fines_semana: 1,
          });
          return dispositivos;
        });
      try {
        const segundo = await motor.execute(
          evento({
            tipo_mensaje: 'PREVENCION_RECAIDA',
            evento: 'CRAVING_ELEVADO',
          }),
        );
        expect(segundo.estado_entrega).toBe('ENTREGADA');
        const dia = diaColombia(new Date());
        expect(
          await repo.resumenCupo(usuario, dia.inicio, dia.fin, randomUUID(), 1),
        ).toMatchObject({ cantidad: 1 });
      } finally {
        pausa.mockRestore();
      }
    });

    it('Regresión: RF-87 y RF-97 permiten la entrega prioritaria al reducir el cupo de una cola pendiente', async () => {
      await parametro('LIMITE_DIARIO', { dias_habiles: 2, fines_semana: 2 });
      respuesta = { tipo: 'TRANSITORIO', detalle: 'HTTP_503' };
      const bajaEvento = evento();
      const altaEvento = evento({
        tipo_mensaje: 'PREVENCION_RECAIDA',
        evento: 'CRAVING_ELEVADO',
      });
      const baja = await motor.execute(bajaEvento);
      const alta = await motor.execute(altaEvento);
      expect(baja.estado_entrega).toBe('PENDIENTE');
      expect(alta.estado_entrega).toBe('PENDIENTE');
      expect(mensajes).toHaveLength(2);
      await parametro('LIMITE_DIARIO', { dias_habiles: 1, fines_semana: 1 });
      respuesta = { tipo: 'ACEPTADA' };
      await lista(baja.id_notificacion);
      await lista(alta.id_notificacion);
      await motor.execute(altaEvento);
      await motor.execute(bajaEvento);
      const bajaFinal = await historial(baja.id_notificacion);
      const altaFinal = await historial(alta.id_notificacion);
      expect(altaFinal.estado_entrega).toBe('ENTREGADA');
      expect(mensajes).toHaveLength(3);
    });
    it('RF-97: mantiene en cola los errores transitorios durante la vigencia del mensaje', async () => {
      const e = evento({
        tipo_mensaje: 'PREVENCION_RECAIDA',
        evento: 'CRAVING_ELEVADO',
      });
      respuesta = { tipo: 'TRANSITORIO', detalle: 'HTTP_503' };
      const inicial = await motor.execute(e);
      expect(inicial.estado_entrega).toBe('PENDIENTE');
      for (let i = 0; i < 4; i++) {
        await lista(inicial.id_notificacion);
        expect(await motor.execute(e)).toMatchObject({
          estado_entrega: 'PENDIENTE',
        });
      }
      respuesta = { tipo: 'ACEPTADA' };
      await lista(inicial.id_notificacion);
      expect(await motor.execute(e)).toMatchObject({
        estado_entrega: 'ENTREGADA',
      });
      expect(mensajes).toHaveLength(6);
    });
  },
);
