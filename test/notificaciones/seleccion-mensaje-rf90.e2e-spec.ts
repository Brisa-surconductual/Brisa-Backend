import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { SeleccionarMensajeUseCase } from '../../src/modules/notificaciones/application/use-cases/seleccionar-mensaje.use-case';
import { RegistrarNotificacionHistorialUseCase } from '../../src/modules/notificaciones/application/use-cases/registrar-notificacion-historial.use-case';
import { SeleccionMensajesRepository } from '../../src/modules/notificaciones/domain/repositories/seleccion-mensajes.repository';
import type {
  MomentoEntrega,
  TipoMensaje,
} from '../../src/modules/notificaciones/domain/mensajes.types';
import { NotificacionesModule } from '../../src/modules/notificaciones/notificaciones.module';

// Base local desechable, recién migrada. El propietario prepara los datos y
// el rol de aplicación ejecuta el selector registrado y exportado por M07.
const url = process.env.RF90_TEST_DATABASE_URL;
const urlApp = process.env.RF90_TEST_APP_DATABASE_URL;
const conPostgres = url ? describe : describe.skip;

conPostgres('RF-90: selección de mensajes con M07 y PostgreSQL real', () => {
  jest.setTimeout(60_000);
  let db: Client;
  let modulo: TestingModule;
  let seleccionar: SeleccionarMensajeUseCase;
  let repositorio: SeleccionMensajesRepository;
  let registrar: RegistrarNotificacionHistorialUseCase;
  const actor = randomUUID();
  let usuario: string;
  const anteriorUrl = process.env.DATABASE_URL;

  function validarBase(connection: string) {
    const dbUrl = new URL(connection);
    if (
      dbUrl.hostname !== '127.0.0.1' ||
      !dbUrl.pathname.startsWith('/brisa_rf90_')
    ) {
      throw new Error(
        'RF-90 requiere una base PostgreSQL local exclusiva brisa_rf90_*',
      );
    }
  }

  const crearUsuario = async (
    id: string,
    rol: 'ADMINISTRATIVO' | 'ESTUDIANTE',
  ) => {
    await db.query(
      `INSERT INTO usuario.usuarios(id_usuario,correo_electronico,contrasena_hash,rol)
      VALUES($1,$2,'fixture',$3::usuario.rol_enum)`,
      [id, `${id}@example.invalid`, rol],
    );
  };

  beforeAll(async () => {
    validarBase(url!);
    validarBase(urlApp ?? url!);
    process.env.DATABASE_URL = urlApp ?? url;
    db = new Client({ connectionString: url });
    await db.connect();
    await crearUsuario(actor, 'ADMINISTRATIVO');
    // La semilla de RF-84 no debe determinar los escenarios de prueba.
    await db.query(
      "UPDATE notificaciones.mensajes_notificacion SET estado='INACTIVO' WHERE estado='ACTIVO'",
    );
    modulo = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot({ global: true }),
        NotificacionesModule,
      ],
      providers: [
        {
          provide: 'CONSUMIDOR_RF90',
          inject: [SeleccionarMensajeUseCase],
          useFactory: (caso: SeleccionarMensajeUseCase) => caso,
        },
      ],
    }).compile();
    await modulo.init();
    seleccionar = modulo.get('CONSUMIDOR_RF90');
    repositorio = modulo.get(SeleccionMensajesRepository);
    registrar = modulo.get(RegistrarNotificacionHistorialUseCase);
  });

  beforeEach(async () => {
    usuario = randomUUID();
    await crearUsuario(usuario, 'ESTUDIANTE');
    await db.query(
      "UPDATE notificaciones.mensajes_notificacion SET estado='INACTIVO' WHERE creado_por=$1",
      [actor],
    );
  });

  afterAll(async () => {
    if (modulo) await modulo.close();
    if (db) await db.end();
    if (anteriorUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = anteriorUrl;
  });

  const crear = async (
    momentos: MomentoEntrega[],
    tipo: TipoMensaje = 'RECORDATORIO_USO',
    activo = true,
  ) => {
    const id = randomUUID();
    const texto = `Mensaje ${id}`;
    await db.query(
      `INSERT INTO notificaciones.mensajes_notificacion
      (id_mensaje,tipo,contenido,estado,momentos,validado_en,creado_por,actualizado_por)
      VALUES($1,$2,$3,$4::notificaciones.estado_mensaje_enum,$5::notificaciones.momento_entrega_enum[],
        CASE WHEN $4::notificaciones.estado_mensaje_enum='ACTIVO' THEN now() END,$6,$6)`,
      [id, tipo, texto, activo ? 'ACTIVO' : 'INACTIVO', momentos, actor],
    );
    return {
      idMensaje: id,
      texto,
      momento: momentos.includes('TARDE') ? 'TARDE' : momentos[0],
    };
  };

  const solicitar = (finDeSemana = false) =>
    seleccionar.execute({
      id_usuario: usuario,
      tipo_mensaje: 'RECORDATORIO_USO',
      momento: 'TARDE',
      fin_de_semana: finDeSemana,
    });

  const ayer = () => {
    const hoy = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const hasta = new Date(`${hoy}T00:00:00-05:00`);
    return { desde: new Date(hasta.getTime() - 86400000), hasta };
  };

  const historial = async (
    mensaje: string,
    fecha: Date,
    destinatario = usuario,
    entregar = true,
  ) => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO notificaciones.historial
      (id_notificacion,id_usuario,rol_destinatario,tipo_mensaje,id_mensaje,texto,evento,id_evento,estado_entrega)
      VALUES($1,$2,'ESTUDIANTE','RECORDATORIO_USO',$3,'Mensaje fixture','INACTIVIDAD_DIARIA',$4,'PENDIENTE')`,
      [id, destinatario, mensaje, randomUUID()],
    );
    if (entregar)
      await db.query(
        "UPDATE notificaciones.historial SET estado_entrega='ENTREGADA',entregado_en=$2 WHERE id_notificacion=$1",
        [id, fecha],
      );
  };

  it('cero opciones: devuelve la causa; el solicitante puede registrar NO_ENVIADA en RF-95', async () => {
    await crear(['MANANA']);
    await crear(['TARDE'], 'MOTIVACIONAL');
    await crear(['TARDE'], 'RECORDATORIO_USO', false);
    const resultado = await solicitar();
    expect(resultado).toEqual({
      id_mensaje: null,
      causa: 'SIN_MENSAJE_DISPONIBLE',
    });
    const antes = await db.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM notificaciones.historial WHERE id_usuario=$1',
      [usuario],
    );
    expect(antes.rows[0].total).toBe(0);
    if (resultado.id_mensaje !== null)
      throw new Error('Se esperaba una omisión');
    const omision = await registrar.execute({
      idNotificacion: randomUUID(),
      idUsuario: usuario,
      rolDestinatario: 'ESTUDIANTE',
      tipoMensaje: 'RECORDATORIO_USO',
      idMensaje: null,
      texto: 'No hubo mensaje disponible.',
      evento: 'INACTIVIDAD_DIARIA',
      idEvento: randomUUID(),
      destino: 'DIARIO',
      estadoEntrega: 'NO_ENVIADA',
      causa: resultado.causa,
    });
    expect(omision.notificacion).toMatchObject({
      estadoEntrega: 'NO_ENVIADA',
      causa: 'SIN_MENSAJE_DISPONIBLE',
      idMensaje: null,
    });
  });

  it('una opción válida: devuelve exclusivamente su id y texto y no registra una entrega', async () => {
    const mensaje = await crear(['TARDE']);
    await crear(['NOCHE']);
    await crear(['TARDE'], 'MOTIVACIONAL');
    await crear(['TARDE'], 'RECORDATORIO_USO', false);
    await expect(solicitar()).resolves.toMatchObject({
      id_mensaje: mensaje.idMensaje,
      texto: mensaje.texto,
      restriccion_no_repeticion_aplicada: true,
    });
    const { rows } = await db.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM notificaciones.historial WHERE id_usuario=$1',
      [usuario],
    );
    expect(rows[0].total).toBe(0);
    expect(
      (
        await db.query<{ estado: string }>(
          'SELECT estado FROM notificaciones.mensajes_notificacion WHERE id_mensaje=$1',
          [mensaje.idMensaje],
        )
      ).rows[0].estado,
    ).toBe('ACTIVO');
  });

  it('varias opciones: excluye entregas de ayer, incluidas las del inicio exacto, sin excluir las de otro usuario ni pendientes', async () => {
    const { desde, hasta } = ayer();
    const repetido = await crear(['TARDE']);
    const antiguo = await crear(['TARDE']);
    const actual = await crear(['TARDE']);
    const pendiente = await crear(['TARDE']);
    const otro = await crear(['TARDE']);
    const otroUsuario = randomUUID();
    await crearUsuario(otroUsuario, 'ESTUDIANTE');
    await historial(repetido.idMensaje, desde);
    await historial(antiguo.idMensaje, new Date(desde.getTime() - 1));
    await historial(actual.idMensaje, hasta);
    await historial(pendiente.idMensaje, desde, usuario, false);
    await historial(otro.idMensaje, desde, otroUsuario);
    expect(await repositorio.entregadosEntre(usuario, desde, hasta)).toEqual([
      repetido.idMensaje,
    ]);
    const candidatos = [
      antiguo.idMensaje,
      actual.idMensaje,
      pendiente.idMensaje,
      otro.idMensaje,
    ];
    for (let i = 0; i < 8; i++)
      expect(candidatos).toContain((await solicitar()).id_mensaje);
    const { rows } = await db.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM notificaciones.historial WHERE id_usuario=$1',
      [usuario],
    );
    expect(rows[0].total).toBe(4);
  });

  it('levanta la regla solo si todos los candidatos válidos se entregaron ayer', async () => {
    const primero = await crear(['TARDE']);
    const segundo = await crear(['TARDE']);
    await crear(['MANANA']);
    await historial(primero.idMensaje, ayer().desde);
    await historial(segundo.idMensaje, ayer().desde);
    const resultado = await solicitar();
    expect([primero.idMensaje, segundo.idMensaje]).toContain(
      resultado.id_mensaje,
    );
    expect(resultado).toMatchObject({
      restriccion_no_repeticion_aplicada: false,
      seleccion_con_restriccion_levantada: true,
    });
  });

  it('fin de semana: incorpora la marca adicional y no duplica un mensaje con ambas marcas', async () => {
    const franja = await crear(['TARDE']);
    const fin = await crear(['FIN_DE_SEMANA']);
    const ambos = await crear(['TARDE', 'FIN_DE_SEMANA']);
    await crear(['NOCHE']);
    expect(
      await repositorio.candidatos('RECORDATORIO_USO', 'TARDE', false),
    ).toEqual(expect.arrayContaining([franja, ambos]));
    const candidatos = await repositorio.candidatos(
      'RECORDATORIO_USO',
      'TARDE',
      true,
    );
    expect(candidatos).toHaveLength(3);
    expect(candidatos).toEqual(expect.arrayContaining([franja, fin, ambos]));
    await historial(franja.idMensaje, ayer().desde);
    await historial(ambos.idMensaje, ayer().desde);
    await expect(solicitar(true)).resolves.toMatchObject({
      id_mensaje: fin.idMensaje,
      momento: 'FIN_DE_SEMANA',
      restriccion_no_repeticion_aplicada: true,
    });
    const habil = await solicitar(false);
    expect([franja.idMensaje, ambos.idMensaje]).toContain(habil.id_mensaje);
    expect(habil).toMatchObject({ seleccion_con_restriccion_levantada: true });
  });
});
