import { Logger } from '@nestjs/common';
import { RegistroBitacora } from '../../domain/entities/registro-bitacora.entity';
import { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';
import type { BitacoraNarrativaRepository } from '../../domain/repositories/bitacora-narrativa.repository';
import { BullMqBitacoraAdapter } from './bullmq-bitacora.adapter';

const cola = {
  add: jest.fn(),
  getJobs: jest.fn(),
  on: jest.fn(),
  close: jest.fn(),
  client: Promise.resolve({ status: 'ready' }),
};
const opcionesCola = jest.fn();
let procesar: (trabajo: { data: unknown }) => Promise<void>;

jest.mock('bullmq', () => ({
  Queue: jest.fn((_nombre: string, opciones: unknown) => {
    opcionesCola(opciones);
    return cola;
  }),
  Worker: jest.fn((_nombre: string, fn: typeof procesar) => {
    procesar = fn;
    return { on: jest.fn(), close: jest.fn() };
  }),
}));

const ID = '3f6c1a52-8c0e-4a1d-9a55-0d8f9d0a7b11';
const registro = new RegistroBitacora({
  idRegistro: ID,
  tipoEvento: TipoEventoNarrativo.CAMBIO_ETAPA,
  idUsuario: ID,
  idRecursoNarrativo: null,
  estadoAnterior: null,
  estadoNuevo: { etapa: 'BROTE' },
  idSesion: null,
  marcaTemporal: new Date('2026-12-19T15:00:00.000Z'),
  fechaRegistro: new Date('2026-12-19T15:00:01.000Z'),
});

describe('BullMqBitacoraAdapter (RF-119)', () => {
  const insertar = jest.fn<Promise<void>, [RegistroBitacora]>();
  const url = process.env.AUDITORIA_REDIS_URL;
  let adaptador: BullMqBitacoraAdapter;
  let aviso: jest.SpyInstance;

  const arrancar = async () => {
    adaptador.onApplicationBootstrap();
    await cola.client;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    aviso = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    process.env.AUDITORIA_REDIS_URL = 'redis://localhost:6379';
    adaptador = new BullMqBitacoraAdapter({
      insertar,
    } as unknown as BitacoraNarrativaRepository);
  });

  afterAll(() => {
    process.env.AUDITORIA_REDIS_URL = url;
    if (url === undefined) delete process.env.AUDITORIA_REDIS_URL;
  });

  it('sin Redis configurado no encola', async () => {
    delete process.env.AUDITORIA_REDIS_URL;
    adaptador.onApplicationBootstrap();

    await expect(adaptador.encolar(registro)).rejects.toThrow('no disponible');
  });

  it('encola con el id del evento y conserva los fallidos', async () => {
    await arrancar();
    await adaptador.encolar(registro);

    expect(cola.add).toHaveBeenCalledWith('registrar-evento', registro.datos, {
      jobId: ID,
    });
    expect(opcionesCola).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultJobOptions: {
          attempts: 6,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: true,
          removeOnFail: false,
        },
      }),
    );
  });

  it('el trabajador recupera las fechas y guarda el registro', async () => {
    await arrancar();
    await procesar({
      data: JSON.parse(JSON.stringify(registro.datos)) as unknown,
    });

    expect(insertar).toHaveBeenCalledWith(registro);
  });

  it('reencola los fallidos y lo avisa sin datos del estudiante', async () => {
    const retry = jest.fn().mockResolvedValue(undefined);
    cola.getJobs.mockResolvedValue([{ id: ID, retry }]);
    await arrancar();

    await adaptador.reencolarFallidos();

    expect(retry).toHaveBeenCalled();
    expect(aviso).toHaveBeenCalledWith(
      `Se reencolan 1 eventos narrativos fallidos: ${ID}.`,
    );
  });

  it('reencola primero los más antiguos y uno fallido no frena al resto', async () => {
    const retry = jest.fn().mockResolvedValue(undefined);
    cola.getJobs.mockResolvedValue([
      { id: 'a', retry: jest.fn().mockRejectedValue(new Error('ya está')) },
      { id: 'b', retry },
    ]);
    await arrancar();

    await adaptador.reencolarFallidos();

    expect(cola.getJobs).toHaveBeenCalledWith(['failed'], 0, 99, true);
    expect(retry).toHaveBeenCalled();
  });

  it('si Redis no responde al reencolar, no lanza', async () => {
    cola.getJobs.mockRejectedValue(new Error('sin Redis'));
    await arrancar();

    await expect(adaptador.reencolarFallidos()).resolves.toBeUndefined();
  });
});
