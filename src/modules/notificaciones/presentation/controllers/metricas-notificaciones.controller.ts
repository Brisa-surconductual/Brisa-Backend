import { Controller, Get, Header, UseGuards } from '@nestjs/common';
import {
  ConsultarMetricasNotificacionesUseCase,
  type MetricasNotificaciones,
} from '../../application/use-cases/consultar-metricas-notificaciones.use-case';
import { MetricasTokenGuard } from '../guards/metricas-token.guard';

const METRICAS: [keyof MetricasNotificaciones, string, string][] = [
  [
    'colaDegradada',
    'brisa_notificaciones_cola_degradada',
    'Notificaciones en espera porque el servicio push no respondio.',
  ],
  [
    'pendientes',
    'brisa_notificaciones_pendientes',
    'Notificaciones en espera por cualquier causa.',
  ],
  [
    'permanenciaEntregadasSegundos',
    'brisa_notificaciones_entregadas_permanencia_promedio_seconds',
    'Tiempo promedio entre la creacion y la entrega, entregadas en las ultimas 24 h.',
  ],
  [
    'antiguedadEnEsperaSegundos',
    'brisa_notificaciones_cola_degradada_antiguedad_promedio_seconds',
    'Tiempo promedio que llevan esperando las de la cola degradada.',
  ],
  [
    'proporcionExpiradas',
    'brisa_notificaciones_expiradas_ratio',
    'Proporcion (0 a 1) de EXPIRADA entre las finalizadas creadas en las ultimas 24 h.',
  ],
];

function aTextoPrometheus(valores: MetricasNotificaciones): string {
  return METRICAS.map(
    ([campo, nombre, ayuda]) =>
      `# HELP ${nombre} ${ayuda}\n# TYPE ${nombre} gauge\n${nombre} ${valores[campo]}\n`,
  ).join('');
}

/** RF-97: solo totales, para el recolector; no usa la sesión de la PWA. */
@Controller('notificaciones/metricas')
@UseGuards(MetricasTokenGuard)
export class MetricasNotificacionesController {
  constructor(
    private readonly consultar: ConsultarMetricasNotificacionesUseCase,
  ) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async obtener(): Promise<string> {
    return aTextoPrometheus(await this.consultar.execute());
  }
}
