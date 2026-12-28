import { Logger } from '@nestjs/common';
import type { NotificacionHistorial } from '../../domain/entities/notificacion-historial.entity';
import type { HistorialNotificacionesRepository } from '../../domain/repositories/historial-notificaciones.repository';
import type { EnviosPushRepository } from '../../domain/repositories/envios-push.repository';
import type { SuscripcionesPushRepository } from '../../domain/repositories/suscripciones-push.repository';
import type { OptOutNotificacionesRepository } from '../../domain/repositories/opt-out-notificaciones.repository';
import type { WebPushPort } from '../../domain/ports/web-push.port';
import type { EnvioPush, SuscripcionPush } from '../../domain/push.types';
import { ConfiguracionPush } from '../ports/configuracion-push';
import type { DatosAvisoNuevoEstudiantePort } from '../ports/datos-aviso-nuevo-estudiante.port';
import { ActualizarEstadoNotificacionUseCase } from './actualizar-estado-notificacion.use-case';
import { ConciliarAvisosNuevoEstudianteUseCase } from './conciliar-avisos-nuevo-estudiante.use-case';
import { DespacharAvisoNuevoEstudianteUseCase } from './despachar-aviso-nuevo-estudiante.use-case';
import { EnviarNotificacionPushUseCase } from './enviar-notificacion-push.use-case';
import { ProcesarEnviosPendientesUseCase } from './procesar-envios-pendientes.use-case';
import { RegistrarNotificacionHistorialUseCase } from './registrar-notificacion-historial.use-case';
import { SincronizarHistorialEnvioUseCase } from './sincronizar-historial-envio.use-case';

const TEXTO =
  'Nuevo estudiante ingresado al programa, con el código: P-1A2B3C4D';

/** Arma el caso de uso con sus colaboradores reales sobre almacenes en memoria. */
function montar() {
  const historial: NotificacionHistorial[] = [];
  const envios: EnvioPush[] = [];
  const apagadas = new Set<string>();
  const conSuscripcion = new Set(['admin-1', 'coord-1']);

  const repoHistorial = {
    registrar: (n: NotificacionHistorial) => {
      const previa = historial.find(
        (h) =>
          h.idUsuario === n.idUsuario &&
          h.evento === n.evento &&
          h.idEvento === n.idEvento,
      );
      if (previa)
        return Promise.resolve({ creada: false, notificacion: { ...previa } });
      historial.push({ ...n, creadoEn: new Date() });
      return Promise.resolve({ creada: true, notificacion: { ...n } });
    },
    buscarPorId: (id: string) => {
      const n = historial.find((h) => h.idNotificacion === id);
      return Promise.resolve(n ? { ...n } : null);
    },
    guardarEstado: (c: {
      idNotificacion: string;
      estado: NotificacionHistorial['estadoEntrega'];
      causa: string | null;
      entregadoEn: Date | null;
    }) => {
      const n = historial.find((h) => h.idNotificacion === c.idNotificacion)!;
      Object.assign(n, {
        estadoEntrega: c.estado,
        causa: c.causa,
        entregadoEn: c.entregadoEn,
      });
      return Promise.resolve(true);
    },
    listarAvisosSinCerrar: (minutos: number, limite: number) => {
      const corte = Date.now() - minutos * 60 * 1000;
      return Promise.resolve(
        historial
          .flatMap((h) => {
            const envio =
              envios.find((e) => e.idNotificacion === h.idNotificacion) ?? null;
            const abierto =
              h.estadoEntrega === 'GENERADA' || h.estadoEntrega === 'PENDIENTE';
            const listo = envio
              ? !['PENDIENTE', 'EN_PROCESO'].includes(envio.estado)
              : h.creadoEn.getTime() <= corte;
            return abierto && listo
              ? [
                  {
                    idNotificacion: h.idNotificacion,
                    estadoEntrega: h.estadoEntrega,
                    envio: envio && { ...envio },
                  },
                ]
              : [];
          })
          .slice(0, limite),
      );
    },
  } as unknown as HistorialNotificacionesRepository;

  const repoEnvios: EnviosPushRepository = {
    crear: (e) => {
      const previo = envios.find((x) => x.idNotificacion === e.idNotificacion);
      if (previo) return Promise.resolve({ creado: false, envio: previo });
      const envio: EnvioPush = {
        ...e,
        idEnvio: `envio-${envios.length}`,
        expiraEn: new Date(Date.now() + e.ttlSegundos * 1000),
        estado: 'EN_PROCESO',
        intentos: 0,
        causa: null,
        entregadoEn: null,
      };
      envios.push(envio);
      return Promise.resolve({ creado: true, envio: { ...envio } });
    },
    intentarProtegido: async (actual, ejecutar) => {
      const r = await ejecutar(false);
      Object.assign(
        envios.find((e) => e.idEnvio === actual.idEnvio)!,
        r,
      );
      return r;
    },
    expirarVencidos: () => {
      const vencidos = envios.filter(
        (e) => e.estado === 'PENDIENTE' && e.expiraEn.getTime() <= Date.now(),
      );
      vencidos.forEach((e) => {
        e.estado = 'EXPIRADA';
        e.causa = 'TTL_EXPIRADO_EN_REINTENTO';
      });
      return Promise.resolve(vencidos.length);
    },
    reclamarListos: () => {
      const listos = envios.filter((e) => e.estado === 'PENDIENTE');
      listos.forEach((e) => {
        e.estado = 'EN_PROCESO';
      });
      return Promise.resolve(listos.map((e) => ({ ...e })));
    },
  };

  const suscripciones = {
    listarDeUsuario: (idUsuario: string): Promise<SuscripcionPush[]> =>
      Promise.resolve(
        conSuscripcion.has(idUsuario)
          ? [
              {
                idSuscripcion: idUsuario,
                idUsuario,
                endpoint: `https://push.invalid/${idUsuario}`,
                p256dh: 'p',
                auth: 'a',
              },
            ]
          : [],
      ),
    eliminarPorEndpoint: () => Promise.resolve(),
  } as unknown as SuscripcionesPushRepository;

  const enviar = jest
    .fn<ReturnType<WebPushPort['enviar']>, Parameters<WebPushPort['enviar']>>()
    .mockResolvedValue({ tipo: 'ACEPTADA' });
  const webPush = { disponible: () => true, enviar } as unknown as WebPushPort;

  const optOut: OptOutNotificacionesRepository = {
    desactivadas: (ids) =>
      Promise.resolve(new Set(ids.filter((id) => apagadas.has(id)))),
  };

  const datos = {
    listarDestinatarios: jest.fn().mockResolvedValue([
      { idUsuario: 'admin-1', rol: 'ADMINISTRATIVO' },
      { idUsuario: 'coord-1', rol: 'COORDINADOR_PSI' },
    ]),
    obtenerCodigoParticipante: jest.fn().mockResolvedValue('P-1A2B3C4D'),
  } satisfies DatosAvisoNuevoEstudiantePort;

  const registrar = new RegistrarNotificacionHistorialUseCase(
    repoHistorial,
    optOut,
  );
  const actualizar = new ActualizarEstadoNotificacionUseCase(repoHistorial);
  const sincronizar = new SincronizarHistorialEnvioUseCase(
    repoHistorial,
    actualizar,
  );
  const envio = new EnviarNotificacionPushUseCase(
    repoEnvios,
    suscripciones,
    webPush,
    new ConfiguracionPush(),
    optOut,
  );
  const despachar = new DespacharAvisoNuevoEstudianteUseCase(
    datos,
    registrar,
    actualizar,
    suscripciones,
    envio,
    sincronizar,
  );
  const reintentar = new ProcesarEnviosPendientesUseCase(
    repoEnvios,
    envio,
    new ConciliarAvisosNuevoEstudianteUseCase(
      repoHistorial,
      actualizar,
      sincronizar,
    ),
  );
  const de = (idUsuario: string) =>
    historial.filter((h) => h.idUsuario === idUsuario);

  return {
    despachar,
    reintentar,
    registrar,
    actualizar,
    repoHistorial,
    datos,
    enviar,
    envio,
    repoEnvios,
    historial,
    envios,
    apagadas,
    conSuscripcion,
    de,
  };
}

const evento = (haceMs = 0) => ({
  id_evento_registro: '1e6ecd32-6be8-50bf-adaf-79db4e9eacb4',
  id_usuario_estudiante: '28b0f3f1-aa44-423e-a655-6bc5947c23d1',
  fecha_registro_completo: new Date(Date.now() - haceMs).toISOString(),
});

const cuerposEnviados = (enviar: ReturnType<typeof montar>['enviar']) =>
  enviar.mock.calls.map(
    ([, mensaje]) =>
      JSON.parse(mensaje.cuerpo) as { cuerpo: string; destino: string },
  );

describe('DespacharAvisoNuevoEstudianteUseCase (RF-172)', () => {
  it('envía a cada destinatario el texto exacto, con destino PARTICIPANTES y sin datos del estudiante', async () => {
    const m = montar();
    const e = evento();

    await m.despachar.execute(e);

    expect(m.datos.obtenerCodigoParticipante).toHaveBeenCalledWith(
      e.id_usuario_estudiante,
    );
    expect(cuerposEnviados(m.enviar)).toEqual([
      expect.objectContaining({ cuerpo: TEXTO, destino: 'PARTICIPANTES' }),
      expect.objectContaining({ cuerpo: TEXTO, destino: 'PARTICIPANTES' }),
    ]);
    expect(m.historial).toHaveLength(2);
    for (const fila of m.historial) {
      expect(fila).toMatchObject({
        tipoMensaje: 'NUEVO_ESTUDIANTE',
        evento: 'REGISTRO_COMPLETADO',
        idEvento: e.id_evento_registro,
        texto: TEXTO,
        destino: 'PARTICIPANTES',
        estadoEntrega: 'ENTREGADA',
        causa: null,
      });
      expect(fila.entregadoEn).toBeInstanceOf(Date);
    }
    expect(JSON.stringify(m.historial)).not.toContain(e.id_usuario_estudiante);
    expect(JSON.stringify(m.envios)).not.toContain(e.id_usuario_estudiante);
  });

  it('la vigencia es de 24 horas contadas desde el registro completo', async () => {
    const m = montar();
    await m.despachar.execute(evento(60 * 60 * 1000));
    const [, mensaje] = m.enviar.mock.calls[0];
    expect(mensaje.ttlSegundos).toBeGreaterThan(23 * 3600 - 10);
    expect(mensaje.ttlSegundos).toBeLessThanOrEqual(23 * 3600);
  });

  it('pasada la vigencia no entrega nada y lo deja EXPIRADA', async () => {
    const m = montar();
    await m.despachar.execute(evento(25 * 3600 * 1000));
    expect(m.enviar).not.toHaveBeenCalled();
    expect(m.de('admin-1')[0]).toMatchObject({
      estadoEntrega: 'EXPIRADA',
      causa: 'TTL_SUPERADO',
    });
  });

  it('con el interruptor apagado queda NO_ENVIADA y el otro sí lo recibe', async () => {
    const m = montar();
    m.apagadas.add('coord-1');

    await m.despachar.execute(evento());

    expect(m.de('coord-1')[0]).toMatchObject({
      estadoEntrega: 'NO_ENVIADA',
      causa: 'OPT_OUT_ACTIVO',
    });
    expect(m.de('admin-1')[0].estadoEntrega).toBe('ENTREGADA');
    expect(m.enviar).toHaveBeenCalledTimes(1);
  });

  it('sin suscripción queda NO_ENVIADA y no se invoca el envío', async () => {
    const m = montar();
    m.conSuscripcion.delete('coord-1');

    await m.despachar.execute(evento());

    expect(m.de('coord-1')[0]).toMatchObject({
      estadoEntrega: 'NO_ENVIADA',
      causa: 'SUSCRIPCION_NO_REGISTRADA',
    });
    expect(m.envios.map((e) => e.idUsuario)).toEqual(['admin-1']);
  });

  it('un evento repetido no duplica el historial ni reenvía', async () => {
    const m = montar();
    const e = evento();
    await m.despachar.execute(e);
    await m.despachar.execute(e);
    expect(m.historial).toHaveLength(2);
    expect(m.enviar).toHaveBeenCalledTimes(2);
  });

  it('un aviso que quedó GENERADA se envía en el siguiente intento con el mismo id', async () => {
    const m = montar();
    const e = evento();
    const { notificacion } = await m.registrar.execute({
      idNotificacion: 'previa',
      idUsuario: 'admin-1',
      rolDestinatario: 'ADMINISTRATIVO',
      tipoMensaje: 'NUEVO_ESTUDIANTE',
      idMensaje: null,
      texto: TEXTO,
      evento: 'REGISTRO_COMPLETADO',
      idEvento: e.id_evento_registro,
      destino: 'PARTICIPANTES',
      estadoEntrega: 'GENERADA',
      causa: null,
    });

    await m.despachar.execute(e);

    expect(m.de('admin-1')).toHaveLength(1);
    expect(m.de('admin-1')[0].estadoEntrega).toBe('ENTREGADA');
    expect(m.envios.map((x) => x.idNotificacion)).toContain(
      notificacion.idNotificacion,
    );
  });

  it('el fallo de un destinatario no impide el aviso al otro', async () => {
    const m = montar();
    const real = new ActualizarEstadoNotificacionUseCase(m.repoHistorial);
    jest.spyOn(m.actualizar, 'execute').mockImplementation((cambio) => {
      const fila = m.historial.find(
        (h) => h.idNotificacion === cambio.idNotificacion,
      );
      return fila?.idUsuario === 'admin-1'
        ? Promise.reject(new Error('falla'))
        : real.execute(cambio);
    });

    await expect(m.despachar.execute(evento())).rejects.toBeInstanceOf(
      AggregateError,
    );
    expect(m.de('coord-1')[0].estadoEntrega).toBe('ENTREGADA');
  });

  it('sin código de participante no registra ni envía ningún texto parcial', async () => {
    const m = montar();
    m.datos.obtenerCodigoParticipante.mockRejectedValue(
      new Error('sin código'),
    );
    await expect(m.despachar.execute(evento())).rejects.toThrow('sin código');
    expect(m.historial).toHaveLength(0);
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it('sin equipo activo no hace nada ni genera el código', async () => {
    const m = montar();
    m.datos.listarDestinatarios.mockResolvedValue([]);
    await m.despachar.execute(evento());
    expect(m.historial).toHaveLength(0);
    expect(m.datos.obtenerCodigoParticipante).not.toHaveBeenCalled();
  });

  it('un reintento exitoso deja el historial ENTREGADA', async () => {
    const m = montar();
    m.enviar.mockResolvedValueOnce({ tipo: 'TRANSITORIO', detalle: '503' });
    await m.despachar.execute(evento());
    expect(m.de('admin-1')[0].estadoEntrega).toBe('PENDIENTE');

    await m.reintentar.execute();

    expect(m.de('admin-1')[0].estadoEntrega).toBe('ENTREGADA');
    expect(m.de('admin-1')[0].entregadoEn).toBeInstanceOf(Date);
  });

  describe('conciliación del historial en la tarea periódica', () => {
    const envejecer = (m: ReturnType<typeof montar>) =>
      m.historial.forEach((h) => {
        h.creadoEn = new Date(Date.now() - 6 * 60 * 1000);
      });

    afterEach(() => jest.restoreAllMocks());

    it('si el envío lanza, a los 5 minutos el aviso se cierra FALLIDA', async () => {
      const m = montar();
      jest
        .spyOn(m.envio, 'execute')
        .mockRejectedValue(new Error('sin base de datos'));
      await expect(m.despachar.execute(evento())).rejects.toBeInstanceOf(
        AggregateError,
      );

      await m.reintentar.execute();
      expect(m.de('admin-1')[0].estadoEntrega).toBe('PENDIENTE');

      envejecer(m);
      await m.reintentar.execute();
      for (const fila of m.historial) {
        expect(fila).toMatchObject({
          estadoEntrega: 'FALLIDA',
          causa: 'SERVICIO_PUSH_NO_DISPONIBLE',
        });
      }
    });

    it('si falla la sincronización, se repite en la siguiente pasada', async () => {
      const m = montar();
      const guardar = m.repoHistorial.guardarEstado.bind(
        m.repoHistorial,
      ) as HistorialNotificacionesRepository['guardarEstado'];
      const espia = jest
        .spyOn(m.repoHistorial, 'guardarEstado')
        .mockImplementation((c) =>
          c.estado === 'ENTREGADA'
            ? Promise.reject(new Error('caída'))
            : guardar(c),
        );
      await expect(m.despachar.execute(evento())).rejects.toBeInstanceOf(
        AggregateError,
      );
      const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      await m.reintentar.execute();
      expect(aviso).toHaveBeenCalled();
      expect(m.de('admin-1')[0].estadoEntrega).toBe('PENDIENTE');

      espia.mockRestore();
      await m.reintentar.execute();
      expect(m.de('admin-1')[0].estadoEntrega).toBe('ENTREGADA');
      expect(m.de('admin-1')[0].entregadoEn).toBeInstanceOf(Date);
    });

    it('cierra lo que quedó GENERADA al morir el proceso, pasados 5 minutos', async () => {
      const m = montar();
      await m.registrar.execute({
        idNotificacion: 'huerfana',
        idUsuario: 'admin-1',
        rolDestinatario: 'ADMINISTRATIVO',
        tipoMensaje: 'NUEVO_ESTUDIANTE',
        idMensaje: null,
        texto: TEXTO,
        evento: 'REGISTRO_COMPLETADO',
        idEvento: evento().id_evento_registro,
        destino: 'PARTICIPANTES',
        estadoEntrega: 'GENERADA',
        causa: null,
      });

      await m.reintentar.execute();
      expect(m.historial[0].estadoEntrega).toBe('GENERADA');

      envejecer(m);
      await m.reintentar.execute();
      expect(m.historial[0]).toMatchObject({
        estadoEntrega: 'FALLIDA',
        causa: 'SERVICIO_PUSH_NO_DISPONIBLE',
      });
    });

    it('lo que vence en reintento queda EXPIRADA con TTL_SUPERADO', async () => {
      const m = montar();
      m.enviar.mockResolvedValue({ tipo: 'TRANSITORIO', detalle: '503' });
      await m.despachar.execute(evento());
      m.envios.forEach((e) => {
        e.expiraEn = new Date(Date.now() - 1000);
      });

      await m.reintentar.execute();

      expect(m.de('admin-1')[0]).toMatchObject({
        estadoEntrega: 'EXPIRADA',
        causa: 'TTL_SUPERADO',
      });
    });

    it('el log del despacho no copia el mensaje del error', async () => {
      const m = montar();
      jest
        .spyOn(m.envio, 'execute')
        .mockRejectedValue(new Error('usuario admin-1 rechazado'));
      const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      await expect(m.despachar.execute(evento())).rejects.toBeInstanceOf(
        AggregateError,
      );

      expect(aviso).toHaveBeenCalledWith(expect.stringContaining('Error'));
      expect(JSON.stringify(aviso.mock.calls)).not.toContain('admin-1');
    });
  });
});
