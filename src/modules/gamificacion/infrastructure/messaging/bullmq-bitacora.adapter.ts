import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { Queue, Worker } from 'bullmq';
import { ColaBitacoraPort } from '../../application/ports/cola-bitacora.port';
import {
  RegistroBitacora,
  type RegistroBitacoraProps,
} from '../../domain/entities/registro-bitacora.entity';
import { BitacoraNarrativaRepository } from '../../domain/repositories/bitacora-narrativa.repository';

const COLA = 'bitacora-narrativa';
const REENCOLADO_MS = 5 * 60_000;
const LOTE = 100;

/**
 * RF-119: cola de reintento de la bitácora narrativa. Los trabajos que agotan
 * sus intentos se conservan y se reencolan periódicamente.
 */
@Injectable()
export class BullMqBitacoraAdapter
  extends ColaBitacoraPort
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(BullMqBitacoraAdapter.name);
  private cola?: Queue<RegistroBitacoraProps>;
  private worker?: Worker<RegistroBitacoraProps>;
  private disponible = () => false;

  constructor(private readonly bitacora: BitacoraNarrativaRepository) {
    super();
  }

  onApplicationBootstrap(): void {
    // Mismo Redis que la auditoría, en una cola propia.
    const url = process.env.AUDITORIA_REDIS_URL;
    if (!url) return;
    if (
      !URL.canParse(url) ||
      !['redis:', 'rediss:'].includes(new URL(url).protocol)
    ) {
      this.logger.error('La URL de Redis para la bitácora no es válida.');
      return;
    }

    const cola = new Queue<RegistroBitacoraProps>(COLA, {
      connection: {
        url,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        commandTimeout: 2000,
      },
      defaultJobOptions: {
        attempts: 6,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: true,
        removeOnFail: false,
      },
    });
    this.cola = cola;
    this.worker = new Worker<RegistroBitacoraProps>(
      COLA,
      ({ data }) =>
        this.bitacora.insertar(
          new RegistroBitacora({
            ...data,
            marcaTemporal: new Date(data.marcaTemporal),
            fechaRegistro: new Date(data.fechaRegistro),
          }),
        ),
      { connection: { url, maxRetriesPerRequest: null } },
    );

    const errorRedis = () =>
      this.logger.debug('Redis de la bitácora narrativa no está disponible.');
    cola.on('error', errorRedis);
    this.worker.on('error', errorRedis);
    void cola.client
      .then((cliente) => {
        this.disponible = () => cliente.status === 'ready';
      })
      .catch(errorRedis);
  }

  async encolar({ datos }: RegistroBitacora): Promise<void> {
    if (!this.cola || !this.disponible())
      throw new Error('Cola de la bitácora narrativa no disponible.');
    await this.cola.add('registrar-evento', datos, {
      jobId: datos.idRegistro,
    });
  }

  @Interval('reencolar-bitacora-narrativa', REENCOLADO_MS)
  async reencolarFallidos(): Promise<void> {
    if (!this.cola || !this.disponible()) return;
    try {
      // Los más antiguos primero, para que ninguno se quede atrás.
      const fallidos = await this.cola.getJobs(['failed'], 0, LOTE - 1, true);
      if (fallidos.length === 0) return;
      this.logger.warn(
        `Se reencolan ${fallidos.length} eventos narrativos fallidos: ${fallidos.map((t) => t.id).join(', ')}.`,
      );
      // Uno que no se pueda reencolar no frena al resto.
      await Promise.allSettled(fallidos.map((trabajo) => trabajo.retry()));
    } catch {
      this.logger.warn('No se pudieron reencolar los eventos narrativos.');
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.cola?.close();
  }
}
