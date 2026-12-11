import { ConsultarConfiguracionDiarioUseCase } from './use-cases/consultar-configuracion-diario.use-case';
import { ConsultarDatosDiarioSeguimientoUseCase } from './use-cases/consultar-datos-diario-seguimiento.use-case';
import { ConsultarEstadosEmocionalesUseCase } from './use-cases/consultar-estados-emocionales.use-case';
import { ConsultarGuiasDiarioUseCase } from './use-cases/consultar-guias-diario.use-case';
import { ConsultarMetricasActividadDiarioUseCase } from './use-cases/consultar-metricas-actividad-diario.use-case';
import { EvaluarSugerenciasDiarioUseCase } from './use-cases/evaluar-sugerencias-diario.use-case';
import { ListarHistorialDiarioUseCase } from './use-cases/listar-historial-diario.use-case';
import { ProcesarMetricasDiarioUseCase } from './use-cases/procesar-metricas-diario.use-case';
import { RegistrarEntradaDiarioUseCase } from './use-cases/registrar-entrada-diario.use-case';
import { ResponderSugerenciaDiarioUseCase } from './use-cases/responder-sugerencia-diario.use-case';
import { MetricasActividadDiarioPort } from './ports/metricas-actividad-diario.port';

export const DiarioApplicationProviders = [
  ConsultarConfiguracionDiarioUseCase,
  ConsultarDatosDiarioSeguimientoUseCase,
  ConsultarEstadosEmocionalesUseCase,
  ConsultarGuiasDiarioUseCase,
  ConsultarMetricasActividadDiarioUseCase,
  EvaluarSugerenciasDiarioUseCase,
  ListarHistorialDiarioUseCase,
  ProcesarMetricasDiarioUseCase,
  RegistrarEntradaDiarioUseCase,
  ResponderSugerenciaDiarioUseCase,
  {
    provide: MetricasActividadDiarioPort,
    useExisting: ConsultarMetricasActividadDiarioUseCase,
  },
];
