import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ProcesarMetricasDiarioUseCase } from '../../application/use-cases/procesar-metricas-diario.use-case';
import { Queue, Worker } from 'bullmq';
import { configuracionRedis } from '../../../../shared/infrastructure/messaging/configuracion-redis';
import {
  MetricasActividadDiarioRepository,
  type EventoOutboxDiario,
  type LoteActividadDiario,
} from '../../domain/repositories/metricas-actividad-diario.repository';

export const COLA_METRICAS_DIARIO = 'diario.metricas-actividad';
const MAX_INTENTOS = 6; // Intento inicial y cinco reintentos.
const LIMITE_RELAY = 200;

@Injectable()
export class BullMqMetricasActividadDiarioWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(
    BullMqMetricasActividadDiarioWorker.name,
  );
  private cola?: Queue<LoteActividadDiario>;
  private worker?: Worker<LoteActividadDiario>;
  private envio?: Promise<void>;
  private redisListo = () => false;

  constructor(
    private readonly repositorio: MetricasActividadDiarioRepository,
    private readonly procesarMetricas: ProcesarMetricasDiarioUseCase,
  ) {}

  onApplicationBootstrap(): void {
    const url =
      process.env.DIARIO_METRICAS_REDIS_URL ??
      process.env.CHAT_SEGUIMIENTO_REDIS_URL;
    if (!url) return;
    let conexion: ReturnType<typeof configuracionRedis>;
    try {
      conexion = configuracionRedis(url);
    } catch {
      this.logger.error('La URL de Redis de métricas de Diario no es válida.');
      return;
    }

    const cola = new Queue<LoteActividadDiario>(COLA_METRICAS_DIARIO, {
      connection: {
        ...conexion,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        commandTimeout: 2000,
      },
      defaultJobOptions: {
        attempts: MAX_INTENTOS,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
    this.cola = cola;
    this.worker = new Worker<LoteActividadDiario>(
      COLA_METRICAS_DIARIO,
      ({ data }) =>
        this.procesarMetricas.execute(
          data.idUsuario,
          data.eventos.map(({ idEvento }) => idEvento),
          MAX_INTENTOS,
        ),
      { connection: { ...conexion, maxRetriesPerRequest: null } },
    );

    const informarErrorRedis = () =>
      this.logger.debug('Redis de métricas de Diario no está disponible.');
    cola.on('error', informarErrorRedis);
    this.worker.on('error', informarErrorRedis);
    void cola.client
      .then((cliente) => {
        this.redisListo = () => cliente.status === 'ready';
      })
      .catch(informarErrorRedis);
  }

  @Interval('encolar-metricas-actividad-diario', 1000)
  async encolarPendientes(): Promise<void> {
    if (!this.cola || this.envio || !this.redisListo()) return;
    this.envio = this.encolar(this.cola);
    try {
      await this.envio;
    } catch {
      this.logger.warn('No fue posible encolar las métricas de Diario.');
    } finally {
      this.envio = undefined;
    }
  }

  async onModuleDestroy(): Promise<void> {
    const cola = this.cola;
    this.cola = undefined;
    await this.envio?.catch(() => undefined);
    await this.worker?.close();
    await cola?.close();
  }

  private async encolar(cola: Queue<LoteActividadDiario>): Promise<void> {
    const pendientes = await this.repositorio.listarPendientes(
      LIMITE_RELAY,
      MAX_INTENTOS,
    );
    const porUsuario = new Map<string, EventoOutboxDiario[]>();
    for (const evento of pendientes) {
      const idUsuario = evento.mensaje.payload.id_usuario;
      const eventos = porUsuario.get(idUsuario);
      if (eventos) eventos.push(evento);
      else porUsuario.set(idUsuario, [evento]);
    }
    if (porUsuario.size === 0) return;
    // Redis deduplica por el primer ID del lote. PostgreSQL confirma solo las filas procesadas.
    await cola.addBulk(
      [...porUsuario].map(([idUsuario, eventos]) => ({
        name: 'ENTRADA_REGISTRADA',
        data: { idUsuario, eventos },
        opts: { jobId: `rf50-${eventos[0].idEvento}` },
      })),
    );
  }
}
