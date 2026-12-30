import { Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { UltimaConfiguracionValidaService } from '../../application/services/ultima-configuracion-valida.service';
import { MotorEnvioNotificacionUseCase } from '../../application/use-cases/motor-envio-notificacion.use-case';
import { PARAMETROS_POR_DEFECTO } from '../../domain/policies/parametros.policy';
import type { EnvioPush } from '../../domain/push.types';
import {
  autorizarEntregaMotor,
  type AutorizacionMotor,
} from './autorizar-entrega-motor';

const ID_USUARIO = '00000000-0000-4000-8000-000000000001';
const ID = '00000000-0000-4000-8000-0000000000aa';
const ID_MENSAJE = '00000000-0000-4000-8000-0000000000bb';
/** Lunes 4 de enero de 2027, 10:00 en Colombia. */
const AHORA = new Date('2027-01-04T15:00:00.000Z');
const EXPIRA = new Date('2027-01-05T14:00:00.000Z');

const envio: EnvioPush = {
  idEnvio: 'e1',
  idNotificacion: ID,
  idUsuario: ID_USUARIO,
  payload: { cuerpo: 'Vas bien.', destino: 'CHAT' },
  urgencia: 'normal',
  topic: null,
  expiraEn: EXPIRA,
  estado: 'EN_PROCESO',
  intentos: 0,
  causa: null,
  entregadoEn: null,
};

/** Responde cada consulta de la comprobación final según la tabla que lee. */
function transaccion(parametros: Record<string, unknown>) {
  const responder = (sql: string): unknown[] => {
    if (sql.includes('parametros_notificacion'))
      return Object.entries(parametros).map(([tipo, valor]) => ({
        tipo,
        valor,
      }));
    if (sql.includes('WITH estados')) return [{ cantidad: 0, ultima: null }];
    if (sql.includes('mensajes_notificacion'))
      return [{ id_mensaje: ID_MENSAJE }];
    if (sql.includes('preferencias_usuario')) return [{ apagada: false }];
    if (sql.includes('fn_estado_usuario_motor'))
      return [{ activo: true, es_estudiante: true, graduado: false }];
    if (sql.includes('motor_reclamos')) return [{ vigente: true }];
    return [
      {
        expira_en: EXPIRA,
        estado_entrega: 'PENDIENTE',
        causa: null,
        id_mensaje: ID_MENSAJE,
        tipo_mensaje: 'MOTIVACIONAL',
        texto: 'Vas bien.',
      },
    ];
  };
  return {
    $queryRaw: jest.fn((sql: TemplateStringsArray) =>
      Promise.resolve(responder(sql.join('?'))),
    ),
    $executeRaw: jest.fn().mockResolvedValue(1),
  } as unknown as Prisma.TransactionClient;
}

const INVALIDOS = {
  ...PARAMETROS_POR_DEFECTO,
  LIMITE_DIARIO: { dias_habiles: 9, fines_semana: 9 },
};

describe('autorizarEntregaMotor con parámetros inválidos (RF-89)', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(AHORA);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('autoriza la entrega que el motor evaluó con la última configuración válida', async () => {
    let leidos: Record<string, unknown> = { ...PARAMETROS_POR_DEFECTO };
    const autorizaciones: AutorizacionMotor[] = [];
    const configuracion = new UltimaConfiguracionValidaService();
    const motor = {
      usuariosListos: jest.fn().mockResolvedValue([ID_USUARIO]),
      reclamarUsuario: jest.fn().mockResolvedValue(true),
      liberarUsuario: jest.fn(),
      siguiente: jest.fn().mockResolvedValue({
        historial: {
          idNotificacion: ID,
          idUsuario: ID_USUARIO,
          tipoMensaje: 'MOTIVACIONAL',
          idMensaje: ID_MENSAJE,
          texto: 'Vas bien.',
          destino: 'CHAT',
        },
        expiraEn: EXPIRA,
        creadoEn: AHORA,
        reservadoEn: null,
      }),
      envio: jest.fn().mockResolvedValue(null),
      estadoDestinatario: jest
        .fn()
        .mockResolvedValue({ activo: true, esEstudiante: true }),
      resumenCupo: jest
        .fn()
        .mockResolvedValue({ cantidad: 0, ultimaEntrega: null }),
      reservar: jest.fn().mockResolvedValue(true),
      vigenteReclamo: jest.fn().mockResolvedValue(true),
      aplazar: jest.fn(),
    };
    const enviar = {
      execute: jest.fn(async () => {
        autorizaciones.push(
          await autorizarEntregaMotor(
            transaccion(leidos),
            envio,
            configuracion,
            'token',
          ),
        );
        return {
          idNotificacion: ID,
          estado: 'ENTREGADA',
          causa: null,
          entregadoEn: AHORA,
        };
      }),
    };
    const caso = new MotorEnvioNotificacionUseCase(
      motor as never,
      {} as never,
      { desactivadas: () => Promise.resolve(new Set()) } as never,
      { obtener: () => Promise.resolve(leidos) } as never,
      {} as never,
      enviar as never,
      {} as never,
      { execute: jest.fn() } as never,
      { bloqueado: () => Promise.resolve(false) } as never,
      configuracion,
    );

    await caso.procesarPendientes();
    leidos = INVALIDOS;
    await caso.procesarPendientes();

    expect(autorizaciones.map((a) => a.rechazo)).toEqual([null, null]);
  });

  it('sin ninguna configuración válida previa sigue rechazando por franja', async () => {
    const { rechazo } = await autorizarEntregaMotor(
      transaccion(INVALIDOS),
      envio,
      new UltimaConfiguracionValidaService(),
      'token',
    );

    expect(rechazo).toMatchObject({
      estado: 'PENDIENTE',
      causa: 'FRANJA_HORARIA',
      proximoIntentoEn: new Date(AHORA.getTime() + 15_000),
    });
  });

  it('con lectura válida decide con lo leído y no con el respaldo', async () => {
    const configuracion = new UltimaConfiguracionValidaService();
    configuracion.registrar(PARAMETROS_POR_DEFECTO);

    const { rechazo } = await autorizarEntregaMotor(
      transaccion({
        ...PARAMETROS_POR_DEFECTO,
        FRANJAS_HORARIAS: PARAMETROS_POR_DEFECTO.FRANJAS_HORARIAS.map((f) => ({
          ...f,
          habilitada_dias_habiles: f.segmento === 'NOCHE',
        })),
      }),
      envio,
      configuracion,
      'token',
    );

    expect(rechazo).toMatchObject({
      causa: 'FRANJA_HORARIA',
      // 18:00 en Colombia.
      proximoIntentoEn: new Date('2027-01-04T23:00:00.000Z'),
    });
  });
});
