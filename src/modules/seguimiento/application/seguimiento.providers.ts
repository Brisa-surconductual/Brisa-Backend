import {
  CALCULADORES_INDICADORES,
  type CalculadorIndicadores,
} from './ports/calculador-indicadores';
import { UnidadesConsumoService } from './services/unidades-consumo.service';
import { ActualizarVistaCohorteUsuarioUseCase } from './use-cases/actualizar-vista-cohorte-usuario.use-case';
import { ActualizarParametroSeguimientoUseCase } from './use-cases/actualizar-parametro-seguimiento.use-case';
import { BarridoSesionesChatUseCase } from './use-cases/barrido-sesiones-chat.use-case';
import { CalcularAdherenciaUseCase } from './use-cases/calcular-adherencia.use-case';
import { CalcularConsumoUseCase } from './use-cases/calcular-consumo.use-case';
import { CalcularRachaUseCase } from './use-cases/calcular-racha.use-case';
import { ConsultarRachaUseCase } from './use-cases/consultar-racha.use-case';
import { CalcularIndicadoresClinicosUseCase } from './use-cases/calcular-indicadores-clinicos.use-case';
import { ConsolidarEntradasDiarioUseCase } from './use-cases/consolidar-entradas-diario.use-case';
import { ConsolidarSesionChatUseCase } from './use-cases/consolidar-sesion-chat.use-case';
import { ConsultarAdherenciaGlobalUseCase } from './use-cases/consultar-adherencia-global.use-case';
import { ConsultarFrecuenciaConsumoUseCase } from './use-cases/consultar-frecuencia-consumo.use-case';
import { ConsultarParametrosSeguimientoUseCase } from './use-cases/consultar-parametros-seguimiento.use-case';
import { EjecutarProcesoDiarioUseCase } from './use-cases/ejecutar-proceso-diario.use-case';
import { ProcesarRecalculoUseCase } from './use-cases/procesar-recalculo.use-case';
import { EvaluarInactividadUseCase } from './use-cases/evaluar-inactividad.use-case';

export const SeguimientoApplicationProviders = [
  UnidadesConsumoService,
  ActualizarParametroSeguimientoUseCase,
  ActualizarVistaCohorteUsuarioUseCase,
  BarridoSesionesChatUseCase,
  CalcularAdherenciaUseCase,
  CalcularConsumoUseCase,
  CalcularIndicadoresClinicosUseCase,
  CalcularRachaUseCase,
  ConsultarRachaUseCase,
  ConsolidarEntradasDiarioUseCase,
  ConsolidarSesionChatUseCase,
  ConsultarAdherenciaGlobalUseCase,
  ConsultarFrecuenciaConsumoUseCase,
  ConsultarParametrosSeguimientoUseCase,
  EjecutarProcesoDiarioUseCase,
  ProcesarRecalculoUseCase,
  EvaluarInactividadUseCase,
  // Cada cálculo que migre al motor se añade aquí.
  {
    provide: CALCULADORES_INDICADORES,
    useFactory: (...calculadores: CalculadorIndicadores[]) => calculadores,
    inject: [
      EvaluarInactividadUseCase,
      CalcularConsumoUseCase,
      CalcularRachaUseCase,
      CalcularIndicadoresClinicosUseCase,
      CalcularAdherenciaUseCase,
      ActualizarVistaCohorteUsuarioUseCase,
    ],
  },
];
