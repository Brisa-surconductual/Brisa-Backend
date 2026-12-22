import { Logger } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  SeleccionarMensajeUseCase,
  type SolicitudSeleccionMensaje,
} from './seleccionar-mensaje.use-case';
import type { SeleccionMensajesRepository } from '../../domain/repositories/seleccion-mensajes.repository';
import {
  BancoMensajesNoDisponibleException,
  SeleccionMensajeInvalidaException,
} from '../../domain/exceptions/seleccion-mensaje.exception';

jest.mock('node:crypto', () => ({
  ...jest.requireActual<typeof import('node:crypto')>('node:crypto'),
  randomInt: jest.fn(),
}));
const sortear = randomInt as unknown as jest.Mock<number, [number]>;

describe('SeleccionarMensajeUseCase (RF-90)', () => {
  const entrada: SolicitudSeleccionMensaje = {
    id_usuario: '00000000-0000-4000-8000-000000000001',
    tipo_mensaje: 'MOTIVACIONAL',
    momento: 'TARDE',
    fin_de_semana: false,
  };
  const primero = {
    idMensaje: 'm1',
    texto: 'Cada día cuenta.',
    momento: 'TARDE' as const,
  };
  const segundo = {
    idMensaje: 'm2',
    texto: 'Un paso a la vez.',
    momento: 'TARDE' as const,
  };
  const tercero = {
    idMensaje: 'm3',
    texto: 'Hoy es una oportunidad.',
    momento: 'TARDE' as const,
  };
  const candidatos = jest.fn<
    ReturnType<SeleccionMensajesRepository['candidatos']>,
    Parameters<SeleccionMensajesRepository['candidatos']>
  >();
  const entregadosEntre = jest.fn<
    ReturnType<SeleccionMensajesRepository['entregadosEntre']>,
    Parameters<SeleccionMensajesRepository['entregadosEntre']>
  >();
  let caso: SeleccionarMensajeUseCase;
  let advertir: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T05:00:00Z'));
    candidatos.mockReset().mockResolvedValue([primero]);
    entregadosEntre.mockReset().mockResolvedValue([]);
    sortear.mockReset().mockReturnValue(0);
    advertir = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    caso = new SeleccionarMensajeUseCase({ candidatos, entregadosEntre });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('sin candidatos devuelve la causa y registra la incidencia sin id del usuario', async () => {
    candidatos.mockResolvedValue([]);
    await expect(caso.execute(entrada)).resolves.toEqual({
      id_mensaje: null,
      causa: 'SIN_MENSAJE_DISPONIBLE',
    });
    expect(advertir).toHaveBeenCalledWith({
      codigo: 'SIN_MENSAJE_DISPONIBLE',
      tipo_mensaje: 'MOTIVACIONAL',
      momento: 'TARDE',
      fin_de_semana: false,
    });
    expect(entregadosEntre).not.toHaveBeenCalled();
    expect(sortear).not.toHaveBeenCalled();
  });

  it('selecciona la única opción y preserva el texto', async () => {
    await expect(caso.execute(entrada)).resolves.toEqual({
      id_mensaje: 'm1',
      texto: primero.texto,
      tipo_mensaje: 'MOTIVACIONAL',
      momento: 'TARDE',
      restriccion_no_repeticion_aplicada: true,
      seleccion_con_restriccion_levantada: false,
    });
    expect(candidatos).toHaveBeenCalledWith('MOTIVACIONAL', 'TARDE', false);
    expect(entregadosEntre).toHaveBeenCalledWith(
      entrada.id_usuario,
      new Date('2026-12-31T05:00:00Z'),
      new Date('2027-01-01T05:00:00Z'),
    );
    expect(sortear).toHaveBeenCalledWith(1);
  });

  it.each([
    [0, 'm2'],
    [1, 'm3'],
  ])(
    'peso 0 para ayer y peso 1 para el resto: posición %s',
    async (indice, esperado) => {
      candidatos.mockResolvedValue([primero, segundo, tercero]);
      entregadosEntre.mockResolvedValue(['m1', 'm1', 'fuera-del-banco']);
      sortear.mockReturnValue(Number(indice));
      await expect(caso.execute(entrada)).resolves.toMatchObject({
        id_mensaje: esperado,
        restriccion_no_repeticion_aplicada: true,
      });
      expect(sortear).toHaveBeenCalledWith(2);
    },
  );

  it('si todas las alternativas se entregaron ayer levanta únicamente la restricción de repetición', async () => {
    candidatos.mockResolvedValue([primero, segundo]);
    entregadosEntre.mockResolvedValue(['m1', 'm2']);
    sortear.mockReturnValue(1);
    await expect(caso.execute(entrada)).resolves.toMatchObject({
      id_mensaje: 'm2',
      restriccion_no_repeticion_aplicada: false,
      seleccion_con_restriccion_levantada: true,
    });
    expect(advertir).toHaveBeenCalledWith(
      expect.objectContaining({
        codigo: 'RESTRICCION_NO_REPETICION_LEVANTADA',
      }),
    );
    expect(sortear).toHaveBeenCalledWith(2);
  });

  it('si la única opción se entregó ayer permite repetirla con trazabilidad', async () => {
    entregadosEntre.mockResolvedValue(['m1']);
    await expect(caso.execute(entrada)).resolves.toMatchObject({
      id_mensaje: 'm1',
      restriccion_no_repeticion_aplicada: false,
      seleccion_con_restriccion_levantada: true,
    });
    expect(sortear).toHaveBeenCalledWith(1);
  });

  it('fin de semana se transmite al filtro de candidatos; el día anterior cruza de año correctamente', async () => {
    jest.setSystemTime(new Date('2027-01-01T04:59:59Z'));
    await caso.execute({ ...entrada, fin_de_semana: true });
    expect(candidatos).toHaveBeenCalledWith('MOTIVACIONAL', 'TARDE', true);
    expect(entregadosEntre).toHaveBeenCalledWith(
      entrada.id_usuario,
      new Date('2026-12-30T05:00:00Z'),
      new Date('2026-12-31T05:00:00Z'),
    );
  });

  it('si falla el historial sortea los candidatos y registra la restricción omitida', async () => {
    candidatos.mockResolvedValue([primero, segundo]);
    entregadosEntre.mockRejectedValue(new Error('información privada'));
    sortear.mockReturnValue(1);
    await expect(caso.execute(entrada)).resolves.toMatchObject({
      id_mensaje: 'm2',
      restriccion_no_repeticion_aplicada: false,
      seleccion_con_restriccion_levantada: false,
    });
    expect(sortear).toHaveBeenCalledWith(2);
    expect(advertir).toHaveBeenCalledWith({
      codigo: 'HISTORIAL_NO_DISPONIBLE',
      tipo_mensaje: 'MOTIVACIONAL',
      momento: 'TARDE',
      fin_de_semana: false,
    });
  });

  it('si falla el banco diferencia la indisponibilidad del conjunto vacío', async () => {
    candidatos.mockRejectedValue(new Error('BD desconectada'));
    await expect(caso.execute(entrada)).rejects.toBeInstanceOf(
      BancoMensajesNoDisponibleException,
    );
    expect(entregadosEntre).not.toHaveBeenCalled();
    expect(sortear).not.toHaveBeenCalled();
  });

  it.each([
    { id_usuario: 'invalido' },
    { tipo_mensaje: 'DESCONOCIDO' },
    { momento: 'FIN_DE_SEMANA' },
    { fin_de_semana: 'false' },
  ])(
    'rechaza una entrada inválida antes de consultar datos',
    async (cambio) => {
      await expect(
        caso.execute({ ...entrada, ...cambio } as SolicitudSeleccionMensaje),
      ).rejects.toBeInstanceOf(SeleccionMensajeInvalidaException);
      expect(candidatos).not.toHaveBeenCalled();
      expect(entregadosEntre).not.toHaveBeenCalled();
    },
  );
});
