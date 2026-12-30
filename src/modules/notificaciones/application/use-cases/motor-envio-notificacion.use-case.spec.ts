import { Logger } from '@nestjs/common';
import type { NotificacionHistorial } from '../../domain/entities/notificacion-historial.entity';
import type {
  EnvioMotor,
  SolicitudMotorEnvio,
  SolicitudMotorPersistida,
} from '../../domain/motor-envio.types';
import { PARAMETROS_POR_DEFECTO } from '../../domain/policies/parametros.policy';
import { MotorEnvioNotificacionUseCase } from './motor-envio-notificacion.use-case';
import { UltimaConfiguracionValidaService } from '../services/ultima-configuracion-valida.service';
import { SolicitudMotorNoPersistidaException } from '../../domain/repositories/motor-envio.repository';

const ID_USUARIO = '00000000-0000-4000-8000-000000000001';
const ID = '00000000-0000-4000-8000-0000000000aa';
const ID_MENSAJE = '00000000-0000-4000-8000-0000000000bb';
/** Lunes 4 de enero de 2027, 10:00 en Colombia (día hábil, franja MANANA). */
const AHORA = new Date('2027-01-04T15:00:00.000Z');
const HORA_MS = 3_600_000;
const REVISION = new Date(AHORA.getTime() + 15_000);
/** 07:00 del día siguiente en Colombia. */
const MANANA_SIGUIENTE = new Date('2027-01-05T12:00:00.000Z');

const en = (ms: number) => new Date(AHORA.getTime() + ms);

const entrada: SolicitudMotorEnvio = {
  id_usuario: ID_USUARIO,
  tipo_mensaje: 'MOTIVACIONAL',
  evento: 'LOGRO_CONDUCTUAL',
  id_evento: 'logro-1',
  destino: 'CHAT',
  ocurrido_en: '2027-01-04T14:00:00.000Z',
};

const historialBase: NotificacionHistorial = {
  idNotificacion: ID,
  idUsuario: ID_USUARIO,
  rolDestinatario: 'ESTUDIANTE',
  tipoMensaje: 'MOTIVACIONAL',
  idMensaje: null,
  texto: '',
  evento: 'LOGRO_CONDUCTUAL',
  idEvento: 'logro-1',
  destino: 'CHAT',
  canal: 'WEB_PUSH',
  estadoEntrega: 'PENDIENTE',
  causa: null,
  creadoEn: en(-HORA_MS),
  entregadoEn: null,
  tipoInteraccion: null,
  interaccionEn: null,
  leidaEn: null,
};

const solicitud = (
  cambios: Partial<SolicitudMotorPersistida> = {},
  historial: Partial<NotificacionHistorial> = {},
): SolicitudMotorPersistida => ({
  historial: { ...historialBase, ...historial },
  ocurridoEn: en(-HORA_MS),
  expiraEn: en(23 * HORA_MS),
  creadoEn: en(-HORA_MS),
  reservadoEn: null,
  ...cambios,
});

const envio = (cambios: Partial<EnvioMotor> = {}): EnvioMotor => ({
  idEnvio: 'e1',
  idNotificacion: ID,
  idUsuario: ID_USUARIO,
  payload: { cuerpo: 'Vas bien.', destino: 'CHAT' },
  urgencia: 'normal',
  topic: null,
  expiraEn: en(23 * HORA_MS),
  estado: 'PENDIENTE',
  intentos: 1,
  causa: null,
  entregadoEn: null,
  proximoIntentoEn: en(-1000),
  enCamino: false,
  ...cambios,
});

const entregada = {
  idNotificacion: ID,
  estado: 'ENTREGADA' as const,
  causa: null,
  intentos: 1,
  entregadoEn: AHORA,
};

function crearCaso(pendiente: SolicitudMotorPersistida = solicitud()) {
  const estado = { activo: true, esEstudiante: true, graduado: false };
  const motor = {
    estadoDestinatario: jest.fn().mockResolvedValue(estado),
    vigenciaHoras: jest.fn().mockResolvedValue(24),
    registrar: jest.fn().mockResolvedValue(ID),
    usuariosListos: jest.fn().mockResolvedValue([ID_USUARIO]),
    reclamarUsuario: jest.fn().mockResolvedValue(true),
    liberarUsuario: jest.fn().mockResolvedValue(undefined),
    vigenteReclamo: jest.fn().mockResolvedValue(true),
    cancelarPorGraduacion: jest.fn().mockResolvedValue(undefined),
    siguiente: jest.fn().mockResolvedValue(pendiente),
    resumenCupo: jest
      .fn()
      .mockResolvedValue({ cantidad: 0, ultimaEntrega: null }),
    seleccionar: jest.fn().mockResolvedValue(true),
    reservar: jest.fn().mockResolvedValue(true),
    aplazar: jest.fn().mockResolvedValue(undefined),
    envio: jest.fn().mockResolvedValue(null),
    reclamarEnvio: jest.fn().mockResolvedValue(null),
    terminarEnvio: jest.fn().mockResolvedValue(undefined),
  };
  const historial = {
    buscarPorId: jest.fn().mockResolvedValue(pendiente.historial),
  };
  const optOut = {
    desactivadas: jest.fn().mockResolvedValue(new Set<string>()),
  };
  const parametros = {
    obtener: jest.fn().mockResolvedValue(PARAMETROS_POR_DEFECTO),
  };
  const seleccionar = {
    execute: jest
      .fn()
      .mockResolvedValue({ id_mensaje: ID_MENSAJE, texto: 'Vas bien.' }),
  };
  const enviar = {
    execute: jest.fn().mockResolvedValue(entregada),
    intentar: jest.fn().mockResolvedValue(envio({ estado: 'ENTREGADA' })),
  };
  const actualizar = { execute: jest.fn().mockResolvedValue(undefined) };
  const sincronizar = { execute: jest.fn().mockResolvedValue(undefined) };
  const bloqueoSos = { bloqueado: jest.fn().mockResolvedValue(false) };
  const caso = new MotorEnvioNotificacionUseCase(
    motor,
    historial as never,
    optOut,
    parametros as never,
    seleccionar as never,
    enviar as never,
    actualizar as never,
    sincronizar as never,
    bloqueoSos as never,
    new UltimaConfiguracionValidaService(),
  );
  return {
    caso,
    estado,
    motor,
    historial,
    optOut,
    parametros,
    seleccionar,
    enviar,
    actualizar,
    sincronizar,
    bloqueoSos,
  };
}

type Caso = ReturnType<typeof crearCaso>;

function sinEnvio({ enviar }: Caso): void {
  expect(enviar.execute).not.toHaveBeenCalled();
  expect(enviar.intentar).not.toHaveBeenCalled();
}

const registrada = ({ motor }: Caso) =>
  (motor.registrar.mock.calls as unknown[][])[0];

describe('MotorEnvioNotificacionUseCase (RF-87/88/89/97)', () => {
  let errorLog: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(AHORA);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    errorLog = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('registro de la solicitud', () => {
    it.each<[string, Record<string, unknown>]>([
      ['id de usuario que no es UUID', { id_usuario: 'x' }],
      ['tipo de mensaje desconocido', { tipo_mensaje: 'OTRO' }],
      ['evento desconocido', { evento: 'OTRO' }],
      ['evento del equipo', { evento: 'REGISTRO_COMPLETADO' }],
      ['tipo que no corresponde', { tipo_mensaje: 'RECORDATORIO_USO' }],
      ['id de evento no textual', { id_evento: 7 }],
      ['id de evento vacío', { id_evento: '   ' }],
      ['id de evento de 65 caracteres', { id_evento: 'a'.repeat(65) }],
      ['destino del equipo', { destino: 'PARTICIPANTES' }],
      ['fecha inválida', { ocurrido_en: 'ayer' }],
      ['fecha sin zona', { ocurrido_en: '2027-01-04T09:00:00' }],
      ['fecha futura', { ocurrido_en: '2027-01-04T15:00:01Z' }],
    ])('rechaza %s', async (_, cambio) => {
      const c = crearCaso();
      await expect(c.caso.execute({ ...entrada, ...cambio })).rejects.toThrow(
        'SOLICITUD_MOTOR_INVALIDA',
      );
      expect(c.motor.registrar).not.toHaveBeenCalled();
    });

    it.each([
      ['inexistente', null],
      ['sin rol estudiante', { activo: true, esEstudiante: false }],
    ])('rechaza un destinatario %s', async (_, estado) => {
      const c = crearCaso();
      c.motor.estadoDestinatario.mockResolvedValue(estado);
      await expect(c.caso.execute(entrada)).rejects.toThrow(
        'DESTINATARIO_MOTOR_INVALIDO',
      );
      expect(c.motor.registrar).not.toHaveBeenCalled();
    });

    it('registra NO_ENVIADA el evento puntual de un graduado (RF-171)', async () => {
      const c = crearCaso();
      c.estado.graduado = true;
      c.motor.siguiente.mockResolvedValue(null);
      c.historial.buscarPorId.mockResolvedValue({
        estadoEntrega: 'NO_ENVIADA',
        causa: 'GRADUACION_SIMBOLICA',
      });
      await expect(c.caso.execute(entrada)).resolves.toEqual({
        id_notificacion: ID,
        estado_entrega: 'NO_ENVIADA',
        causa: 'GRADUACION_SIMBOLICA',
      });
      expect(registrada(c)[0]).toMatchObject({
        estadoEntrega: 'NO_ENVIADA',
        causa: 'GRADUACION_SIMBOLICA',
      });
      sinEnvio(c);
    });

    it('omite al graduado en un ciclo programado sin registrar (RF-171)', async () => {
      const c = crearCaso();
      c.estado.graduado = true;
      await expect(c.caso.executeProgramado(entrada)).resolves.toBeNull();
      expect(c.motor.registrar).not.toHaveBeenCalled();
      expect(c.motor.reclamarUsuario).not.toHaveBeenCalled();
    });

    it('devuelve null si el repositorio no registra el evento programado', async () => {
      const c = crearCaso();
      c.motor.registrar.mockResolvedValue(null);
      await expect(c.caso.executeProgramado(entrada)).resolves.toBeNull();
      expect(c.motor.reclamarUsuario).not.toHaveBeenCalled();
    });

    it('execute falla si el evento puntual no quedó registrado', async () => {
      const c = crearCaso();
      c.motor.registrar.mockResolvedValue(null);
      const fallo = c.caso.execute(entrada);
      await expect(fallo).rejects.toBeInstanceOf(
        SolicitudMotorNoPersistidaException,
      );
      await expect(fallo).rejects.toMatchObject({
        codigo: 'SOLICITUD_MOTOR_NO_PERSISTIDA',
        cause: new Error('No se registró el evento puntual.'),
      });
    });

    it('falla si no existe el historial de la solicitud registrada', async () => {
      const c = crearCaso();
      c.motor.siguiente.mockResolvedValue(null);
      c.historial.buscarPorId.mockResolvedValue(null);
      const fallo = c.caso.execute(entrada);
      await expect(fallo).rejects.toBeInstanceOf(
        SolicitudMotorNoPersistidaException,
      );
      await expect(fallo).rejects.toMatchObject({
        codigo: 'SOLICITUD_MOTOR_NO_PERSISTIDA',
        cause: new Error('No existe el historial de la solicitud registrada.'),
      });
    });

    it.each([
      ['OPT_OUT_ACTIVO', true, true],
      ['USUARIO_INACTIVO', false, false],
    ])('registra NO_ENVIADA con %s', async (causa, apagadas, activo) => {
      const c = crearCaso();
      c.estado.activo = activo;
      if (apagadas)
        c.optOut.desactivadas.mockResolvedValue(new Set([ID_USUARIO]));
      c.motor.siguiente.mockResolvedValue(null);
      await c.caso.execute(entrada);
      expect(registrada(c)[0]).toMatchObject({
        estadoEntrega: 'NO_ENVIADA',
        causa,
      });
    });

    it('registra PENDIENTE sin texto, con id de evento recortado y prioridad', async () => {
      const c = crearCaso();
      c.motor.siguiente.mockResolvedValue(null);
      await c.caso.execute({ ...entrada, id_evento: '  logro-1  ' });
      const [nueva, ocurrido, expira, prioridad, programado] = registrada(c);
      expect(nueva).toMatchObject({
        texto: '',
        idMensaje: null,
        idEvento: 'logro-1',
        estadoEntrega: 'PENDIENTE',
        causa: null,
      });
      expect(ocurrido).toEqual(new Date(entrada.ocurrido_en));
      expect(expira).toEqual(en(23 * HORA_MS));
      expect(prioridad).toBe(4);
      expect(programado).toBe(false);
    });

    it.each<[string, () => Promise<number | null>]>([
      ['ausente', () => Promise.resolve(null)],
      ['cero', () => Promise.resolve(0)],
      ['negativa', () => Promise.resolve(-1)],
      ['decimal', () => Promise.resolve(1.5)],
      ['mayor a 24', () => Promise.resolve(25)],
      ['no consultable', () => Promise.reject(new Error('bd'))],
    ])(
      'con vigencia %s usa 2 h y registra la incidencia (RF-97)',
      async (_, vigencia) => {
        const c = crearCaso();
        c.motor.vigenciaHoras.mockImplementation(vigencia);
        c.motor.siguiente.mockResolvedValue(null);
        await c.caso.execute(entrada);
        // Ocurrido hace 1 h: vence 1 h después de ahora.
        expect(registrada(c)[2]).toEqual(en(HORA_MS));
        expect(errorLog).toHaveBeenCalledWith({
          codigo: 'VIGENCIA_INVALIDA',
          tipo: 'MOTIVACIONAL',
        });
      },
    );
  });

  describe('reclamo y errores', () => {
    it('con el reclamo de usuario rechazado no procesa ni libera', async () => {
      const c = crearCaso();
      c.motor.reclamarUsuario.mockResolvedValue(false);
      await expect(c.caso.procesarPendientes()).resolves.toBe(0);
      expect(c.motor.siguiente).not.toHaveBeenCalled();
      expect(c.motor.liberarUsuario).not.toHaveBeenCalled();
    });

    it('aplaza y libera el usuario si el proceso falla', async () => {
      const c = crearCaso();
      c.seleccionar.execute.mockRejectedValue(new Error('banco'));
      await expect(c.caso.procesarPendientes()).resolves.toBe(1);
      expect(c.motor.aplazar).toHaveBeenCalledWith(
        ID,
        REVISION,
        'SERVICIO_PUSH_NO_DISPONIBLE',
      );
      expect(c.motor.liberarUsuario).toHaveBeenCalledTimes(1);
      sinEnvio(c);
    });

    it('libera con el mismo token con el que reclamó', async () => {
      const c = crearCaso();
      await c.caso.procesarPendientes();
      expect(c.motor.liberarUsuario.mock.calls).toEqual(
        c.motor.reclamarUsuario.mock.calls,
      );
    });

    it('procesarPendientes pasa el límite y cuenta solo los procesados', async () => {
      const c = crearCaso();
      c.motor.usuariosListos.mockResolvedValue(['a', 'b', 'c']);
      c.motor.reclamarUsuario
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false)
        .mockRejectedValueOnce(new Error('bd'));
      await expect(c.caso.procesarPendientes(7)).resolves.toBe(1);
      expect(c.motor.usuariosListos).toHaveBeenCalledWith(7);
    });

    it('usa 50 como límite por defecto y no cuenta usuarios sin solicitud', async () => {
      const c = crearCaso();
      c.motor.siguiente.mockResolvedValue(null);
      await expect(c.caso.procesarPendientes()).resolves.toBe(0);
      expect(c.motor.usuariosListos).toHaveBeenCalledWith(50);
      expect(c.motor.liberarUsuario).toHaveBeenCalledTimes(1);
    });
  });

  describe('compuertas antes de entregar', () => {
    it.each(['ENTREGADA', 'FALLIDA', 'EXPIRADA', 'CANCELADA'] as const)(
      'concilia un envío ya %s sin reenviar',
      async (estado) => {
        const c = crearCaso();
        const terminado = envio({ estado });
        c.motor.envio.mockResolvedValue(terminado);
        await c.caso.procesarPendientes();
        expect(c.sincronizar.execute).toHaveBeenCalledWith(terminado);
        expect(c.motor.estadoDestinatario).not.toHaveBeenCalled();
        sinEnvio(c);
      },
    );

    it('cancela por graduación (RF-171)', async () => {
      const c = crearCaso();
      c.estado.graduado = true;
      await c.caso.procesarPendientes();
      expect(c.motor.cancelarPorGraduacion).toHaveBeenCalledWith(ID_USUARIO);
      sinEnvio(c);
    });

    it('cancela si las notificaciones están apagadas', async () => {
      const c = crearCaso();
      c.optOut.desactivadas.mockResolvedValue(new Set([ID_USUARIO]));
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'CANCELADA',
        causa: 'OPT_OUT_ACTIVO',
      });
      sinEnvio(c);
    });

    it.each([
      ['inactivo', { activo: false, esEstudiante: true, graduado: false }],
      [
        'sin rol estudiante',
        { activo: true, esEstudiante: false, graduado: false },
      ],
      ['inexistente', null],
    ])('no envía a un usuario %s', async (_, estado) => {
      const c = crearCaso();
      c.motor.estadoDestinatario.mockResolvedValue(estado);
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'NO_ENVIADA',
        causa: 'USUARIO_INACTIVO',
      });
      sinEnvio(c);
    });

    it.each([
      ['TTL_SUPERADO', -HORA_MS],
      ['BACKLOG_OBSOLETO', -24 * HORA_MS],
    ])('expira la solicitud vencida con %s (RF-97)', async (causa, creado) => {
      const c = crearCaso(solicitud({ expiraEn: AHORA, creadoEn: en(creado) }));
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'EXPIRADA',
        causa,
      });
      sinEnvio(c);
    });

    it('al terminar una solicitud con envío pendiente termina también el envío', async () => {
      const c = crearCaso(solicitud({ expiraEn: AHORA }));
      c.motor.envio.mockResolvedValue(envio());
      await c.caso.procesarPendientes();
      expect(c.motor.terminarEnvio).toHaveBeenCalledWith(
        ID,
        'EXPIRADA',
        'TTL_SUPERADO',
      );
    });

    it('al terminar, si el push ya quedó ENTREGADA, concilia en vez de cerrar', async () => {
      const c = crearCaso(solicitud({ expiraEn: AHORA }));
      const terminado = envio({ estado: 'ENTREGADA' });
      c.motor.envio
        .mockResolvedValueOnce(envio())
        .mockResolvedValueOnce(terminado);
      await c.caso.procesarPendientes();
      expect(c.sincronizar.execute).toHaveBeenCalledWith(terminado);
      expect(c.motor.terminarEnvio).not.toHaveBeenCalled();
      expect(c.actualizar.execute).not.toHaveBeenCalled();
    });

    it('no vuelve a cambiar un historial que ya no está PENDIENTE', async () => {
      const c = crearCaso(solicitud({ expiraEn: AHORA }));
      c.historial.buscarPorId.mockResolvedValue({
        ...historialBase,
        estadoEntrega: 'CANCELADA',
      });
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).not.toHaveBeenCalled();
    });

    it('aplaza con SOS activo antes de seleccionar el mensaje (RF-161)', async () => {
      const c = crearCaso();
      c.bloqueoSos.bloqueado.mockResolvedValue(true);
      await c.caso.procesarPendientes();
      expect(c.motor.aplazar).toHaveBeenCalledWith(ID, REVISION, 'SOS_ACTIVO');
      expect(c.seleccionar.execute).not.toHaveBeenCalled();
      sinEnvio(c);
    });

    it('aplaza si el SOS comienza después de seleccionar (RF-161)', async () => {
      const c = crearCaso();
      c.bloqueoSos.bloqueado
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      await c.caso.procesarPendientes();
      expect(c.seleccionar.execute).toHaveBeenCalled();
      expect(c.motor.aplazar).toHaveBeenCalledWith(ID, REVISION, 'SOS_ACTIVO');
      sinEnvio(c);
    });

    it('sin parámetros y sin configuración previa aplaza (RF-89)', async () => {
      const c = crearCaso();
      c.parametros.obtener.mockRejectedValue(new Error('bd'));
      await c.caso.procesarPendientes();
      expect(c.motor.aplazar).toHaveBeenCalledWith(
        ID,
        REVISION,
        'FRANJA_HORARIA',
      );
      sinEnvio(c);
    });

    it('sin parámetros usa la última configuración válida (RF-89)', async () => {
      const c = crearCaso();
      await c.caso.procesarPendientes();
      c.parametros.obtener.mockRejectedValue(new Error('bd'));
      await c.caso.procesarPendientes();
      expect(c.enviar.execute).toHaveBeenCalledTimes(2);
      expect(c.motor.aplazar).not.toHaveBeenCalled();
    });

    it('una configuración leída pero inválida no reemplaza la última válida', async () => {
      const c = crearCaso();
      await c.caso.procesarPendientes();
      c.parametros.obtener.mockResolvedValue({
        ...PARAMETROS_POR_DEFECTO,
        LIMITE_DIARIO: { dias_habiles: 9, fines_semana: 9 },
      });
      c.motor.resumenCupo.mockResolvedValue({
        cantidad: 2,
        ultimaEntrega: null,
      });
      await c.caso.procesarPendientes();
      expect(c.enviar.execute).toHaveBeenCalledTimes(1);
    });

    it('fuera de franja aplaza hasta la siguiente (RF-89)', async () => {
      // 06:00 en Colombia.
      jest.setSystemTime(new Date('2027-01-04T11:00:00Z'));
      const c = crearCaso();
      await c.caso.procesarPendientes();
      expect(c.motor.aplazar).toHaveBeenCalledWith(
        ID,
        new Date('2027-01-04T12:00:00Z'),
        'FRANJA_HORARIA',
      );
      sinEnvio(c);
    });

    it('sin otra franja dentro de la vigencia aplaza hasta el vencimiento', async () => {
      jest.setSystemTime(new Date('2027-01-04T11:00:00Z'));
      const expiraEn = new Date('2027-01-04T11:30:00Z');
      const c = crearCaso(solicitud({ expiraEn }));
      await c.caso.procesarPendientes();
      expect(c.motor.aplazar).toHaveBeenCalledWith(
        ID,
        expiraEn,
        'FRANJA_HORARIA',
      );
    });
  });

  describe('límite diario e intervalo (RF-87, RF-88)', () => {
    const lleno = (c: Caso) =>
      c.motor.resumenCupo.mockResolvedValue({
        cantidad: 2,
        ultimaEntrega: null,
      });

    it('consulta el cupo del día en Colombia excluyendo la solicitud', async () => {
      const c = crearCaso();
      await c.caso.procesarPendientes();
      expect(c.motor.resumenCupo).toHaveBeenCalledWith(
        ID_USUARIO,
        new Date('2027-01-04T05:00:00Z'),
        new Date('2027-01-05T05:00:00Z'),
        ID,
        2,
      );
    });

    it('en fin de semana el límite es 3', async () => {
      // Sábado 9 de enero de 2027, 10:00 en Colombia.
      jest.setSystemTime(new Date('2027-01-09T15:00:00Z'));
      const c = crearCaso(
        solicitud({ expiraEn: new Date('2027-01-10T14:00:00Z') }),
      );
      lleno(c);
      await c.caso.procesarPendientes();
      expect(c.enviar.execute).toHaveBeenCalled();
    });

    it('termina NO_ENVIADA la solicitud nueva sin cupo', async () => {
      const c = crearCaso();
      lleno(c);
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'NO_ENVIADA',
        causa: 'LIMITE_DIARIO',
      });
      expect(c.motor.aplazar).not.toHaveBeenCalled();
      sinEnvio(c);
    });

    // Comportamiento actual: con el cupo lleno por otras, el reintento no se
    // envía ni se cierra, aunque tuviera reserva; espera al día siguiente
    // (RF-97, restricción 4).
    it.each([
      ['reservada sin envío', AHORA, null],
      ['con envío pendiente de reintento', null, envio()],
      ['de prioridad máxima ya reservada', AHORA, envio()],
    ])(
      'aplaza al día siguiente la solicitud %s con el límite lleno',
      async (_, reservadoEn, previo) => {
        const c = crearCaso(
          solicitud({ reservadoEn }, { tipoMensaje: 'PREVENCION_RECAIDA' }),
        );
        c.motor.envio.mockResolvedValue(previo);
        lleno(c);
        await c.caso.procesarPendientes();
        expect(c.motor.aplazar).toHaveBeenCalledWith(
          ID,
          MANANA_SIGUIENTE,
          'LIMITE_DIARIO',
        );
        expect(c.actualizar.execute).not.toHaveBeenCalled();
        sinEnvio(c);
      },
    );

    it('el reintento reservado conserva su cupo si las demás no llenan el límite', async () => {
      const c = crearCaso(solicitud({ reservadoEn: AHORA }));
      const previo = envio();
      c.motor.envio.mockResolvedValue(previo);
      c.motor.reclamarEnvio.mockResolvedValue(previo);
      // El conteo excluye la propia solicitud.
      c.motor.resumenCupo.mockResolvedValue({
        cantidad: 1,
        ultimaEntrega: null,
      });
      await c.caso.procesarPendientes();
      expect(c.enviar.intentar).toHaveBeenCalled();
    });

    it('aplaza si el intervalo mínimo aún no se cumple', async () => {
      const c = crearCaso();
      c.motor.resumenCupo.mockResolvedValue({
        cantidad: 1,
        ultimaEntrega: en(-HORA_MS),
      });
      await c.caso.procesarPendientes();
      expect(c.motor.aplazar).toHaveBeenCalledWith(
        ID,
        en(2 * HORA_MS),
        'INTERVALO_MINIMO',
      );
      sinEnvio(c);
    });

    it('envía cuando se cumplen exactamente 3 horas', async () => {
      const c = crearCaso();
      c.motor.resumenCupo.mockResolvedValue({
        cantidad: 1,
        ultimaEntrega: en(-3 * HORA_MS),
      });
      await c.caso.procesarPendientes();
      expect(c.enviar.execute).toHaveBeenCalled();
    });

    it('termina NO_ENVIADA si no seguirá vigente al cumplirse el intervalo', async () => {
      const c = crearCaso(solicitud({ expiraEn: en(HORA_MS) }));
      c.motor.resumenCupo.mockResolvedValue({
        cantidad: 1,
        ultimaEntrega: en(-HORA_MS),
      });
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'NO_ENVIADA',
        causa: 'INTERVALO_MINIMO',
      });
    });

    it('con envío previo sin ventana tras el intervalo, cancela el envío y termina NO_ENVIADA', async () => {
      const c = crearCaso(solicitud({ expiraEn: en(HORA_MS) }));
      c.motor.envio.mockResolvedValue(envio());
      c.motor.resumenCupo.mockResolvedValue({
        cantidad: 1,
        ultimaEntrega: en(-HORA_MS),
      });
      await c.caso.procesarPendientes();
      expect(c.motor.terminarEnvio).toHaveBeenCalledWith(
        ID,
        'CANCELADA',
        'INTERVALO_MINIMO',
      );
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'NO_ENVIADA',
        causa: 'INTERVALO_MINIMO',
      });
      expect(c.motor.aplazar).not.toHaveBeenCalled();
    });

    it.each([
      [null, 'SERVICIO_PUSH_NO_DISPONIBLE'],
      ['SOS_ACTIVO' as const, 'SOS_ACTIVO'],
    ])(
      'respeta la espera del reintento programado (causa %s)',
      async (causa, esperada) => {
        const c = crearCaso();
        c.motor.envio.mockResolvedValue(
          envio({ proximoIntentoEn: en(60_000), causa }),
        );
        await c.caso.procesarPendientes();
        expect(c.motor.aplazar).toHaveBeenCalledWith(ID, en(60_000), esperada);
        sinEnvio(c);
      },
    );
  });

  describe('selección, reserva y revalidación', () => {
    it('selecciona el mensaje según el momento y el tipo de día', async () => {
      const c = crearCaso();
      await c.caso.procesarPendientes();
      expect(c.seleccionar.execute).toHaveBeenCalledWith({
        id_usuario: ID_USUARIO,
        tipo_mensaje: 'MOTIVACIONAL',
        momento: 'MANANA',
        fin_de_semana: false,
      });
      expect(c.motor.seleccionar).toHaveBeenCalledWith(
        ID,
        ID_MENSAJE,
        'Vas bien.',
      );
    });

    it('sin mensaje disponible termina NO_ENVIADA', async () => {
      const c = crearCaso();
      c.seleccionar.execute.mockResolvedValue({ id_mensaje: null });
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'NO_ENVIADA',
        causa: 'SIN_MENSAJE_DISPONIBLE',
      });
      sinEnvio(c);
    });

    it.each(['seleccionar', 'reservar', 'vigenteReclamo'] as const)(
      'no envía si se pierde en %s',
      async (operacion) => {
        const c = crearCaso();
        c.motor[operacion].mockResolvedValue(false);
        await c.caso.procesarPendientes();
        sinEnvio(c);
        expect(c.motor.aplazar).not.toHaveBeenCalled();
      },
    );

    it('cancela si se gradúa después de reservar', async () => {
      const c = crearCaso();
      c.motor.estadoDestinatario
        .mockResolvedValueOnce(c.estado)
        .mockResolvedValueOnce({ ...c.estado, graduado: true });
      await c.caso.procesarPendientes();
      expect(c.motor.cancelarPorGraduacion).toHaveBeenCalledWith(ID_USUARIO);
      sinEnvio(c);
    });

    it('cancela si apaga las notificaciones después de reservar', async () => {
      const c = crearCaso();
      c.optOut.desactivadas
        .mockResolvedValueOnce(new Set<string>())
        .mockResolvedValueOnce(new Set([ID_USUARIO]));
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'CANCELADA',
        causa: 'OPT_OUT_ACTIVO',
      });
      sinEnvio(c);
    });

    it('no envía si queda inactivo después de reservar', async () => {
      const c = crearCaso();
      c.motor.estadoDestinatario
        .mockResolvedValueOnce(c.estado)
        .mockResolvedValueOnce({ ...c.estado, activo: false });
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'NO_ENVIADA',
        causa: 'USUARIO_INACTIVO',
      });
      sinEnvio(c);
    });

    it('expira si la vigencia termina durante la selección', async () => {
      const c = crearCaso(solicitud({ expiraEn: en(5000) }));
      c.motor.reservar.mockImplementation(() => {
        jest.setSystemTime(en(5000));
        return Promise.resolve(true);
      });
      await c.caso.procesarPendientes();
      expect(c.actualizar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        estado: 'EXPIRADA',
        causa: 'TTL_SUPERADO',
      });
      sinEnvio(c);
    });

    it('aplaza si la franja cierra durante la selección', async () => {
      // 21:59:59 en Colombia; la franja NOCHE cierra al terminar ese minuto.
      jest.setSystemTime(new Date('2027-01-05T02:59:59Z'));
      const c = crearCaso(
        solicitud({ expiraEn: new Date('2027-01-05T20:00:00Z') }),
      );
      c.motor.reservar.mockImplementation(() => {
        jest.setSystemTime(new Date('2027-01-05T03:00:00Z'));
        return Promise.resolve(true);
      });
      await c.caso.procesarPendientes();
      expect(c.motor.aplazar).toHaveBeenCalledWith(
        ID,
        MANANA_SIGUIENTE,
        'FRANJA_HORARIA',
      );
      sinEnvio(c);
    });
  });

  describe('entrega', () => {
    it('envía con el TTL restante, el texto elegido y urgencia normal', async () => {
      const c = crearCaso();
      await c.caso.procesarPendientes();
      expect(c.enviar.execute).toHaveBeenCalledWith({
        idNotificacion: ID,
        idUsuario: ID_USUARIO,
        payload: { cuerpo: 'Vas bien.', destino: 'CHAT' },
        ttlSegundos: 23 * 3600,
        tokenMotor: expect.any(String) as string,
        urgencia: 'normal',
      });
      expect(c.sincronizar.execute).toHaveBeenCalledWith(entregada);
      expect(c.motor.aplazar).not.toHaveBeenCalled();
    });

    it.each([
      ['PREVENCION_RECAIDA', 'high'],
      ['RACHA_EN_PAUSA', 'normal'],
      ['ACOMPANAMIENTO_EMOCIONAL', 'normal'],
      ['CELEBRACION_LOGRO', 'normal'],
      ['RECORDATORIO_USO', 'normal'],
    ] as const)('envía %s con urgencia %s', async (tipoMensaje, urgencia) => {
      const c = crearCaso(solicitud({}, { tipoMensaje }));
      await c.caso.procesarPendientes();
      expect(c.enviar.execute).toHaveBeenCalledWith(
        expect.objectContaining({ urgencia }),
      );
    });

    it('no vuelve a seleccionar un mensaje ya asignado', async () => {
      const c = crearCaso(
        solicitud({}, { idMensaje: ID_MENSAJE, texto: 'Ya elegido.' }),
      );
      await c.caso.procesarPendientes();
      expect(c.seleccionar.execute).not.toHaveBeenCalled();
      expect(c.enviar.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: { cuerpo: 'Ya elegido.', destino: 'CHAT' },
        }),
      );
    });

    it('reintenta el envío existente sin crear otro', async () => {
      const c = crearCaso();
      const reclamado = envio({ estado: 'EN_PROCESO' });
      const resultado = envio({ estado: 'ENTREGADA' });
      c.motor.envio.mockResolvedValue(envio());
      c.motor.reclamarEnvio.mockResolvedValue(reclamado);
      c.enviar.intentar.mockResolvedValue(resultado);
      await c.caso.procesarPendientes();
      expect(c.enviar.intentar).toHaveBeenCalledWith(
        reclamado,
        expect.any(String),
      );
      expect(c.enviar.execute).not.toHaveBeenCalled();
      expect(c.sincronizar.execute).toHaveBeenCalledWith(resultado);
    });

    it('aplaza si no logra reclamar el envío existente', async () => {
      const c = crearCaso();
      c.motor.envio.mockResolvedValue(envio());
      await c.caso.procesarPendientes();
      expect(c.motor.aplazar).toHaveBeenCalledWith(
        ID,
        REVISION,
        'SERVICIO_PUSH_NO_DISPONIBLE',
      );
      sinEnvio(c);
    });

    it.each([
      'LIMITE_DIARIO',
      'INTERVALO_MINIMO',
      'FRANJA_HORARIA',
      'SOS_ACTIVO',
    ])('un resultado PENDIENTE por %s conserva la causa', async (causa) => {
      const c = crearCaso();
      c.enviar.execute.mockResolvedValue({
        ...entregada,
        estado: 'PENDIENTE',
        causa,
      });
      await c.caso.procesarPendientes();
      expect(c.motor.aplazar).toHaveBeenCalledWith(ID, REVISION, causa);
    });

    it.each(['PENDIENTE', 'EN_PROCESO'])(
      'un resultado %s del servicio aplaza cerca del próximo intento (RF-97)',
      async (estado) => {
        const c = crearCaso();
        c.enviar.execute.mockResolvedValue({
          ...entregada,
          estado,
          causa: 'SERVICIO_PUSH_NO_DISPONIBLE',
        });
        c.motor.envio
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(envio({ proximoIntentoEn: en(60_000) }));
        await c.caso.procesarPendientes();
        const [id, hasta, causa] = (
          c.motor.aplazar.mock.calls as [string, Date, string][]
        )[0];
        expect([id, causa]).toEqual([ID, 'SERVICIO_PUSH_NO_DISPONIBLE']);
        // Jitter de hasta la quinta parte de la espera.
        expect(hasta.getTime()).toBeGreaterThanOrEqual(en(60_000).getTime());
        expect(hasta.getTime()).toBeLessThan(en(72_000).getTime());
      },
    );

    it('el próximo intento nunca supera la vigencia', async () => {
      const c = crearCaso(solicitud({ expiraEn: en(10_000) }));
      c.enviar.execute.mockResolvedValue({
        ...entregada,
        estado: 'PENDIENTE',
      });
      c.motor.envio
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(envio({ proximoIntentoEn: en(60_000) }));
      await c.caso.procesarPendientes();
      expect(c.motor.aplazar).toHaveBeenCalledWith(
        ID,
        en(10_000),
        'SERVICIO_PUSH_NO_DISPONIBLE',
      );
    });
  });
});
