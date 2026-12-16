import { CierresUnidadPort } from './ports/cierres-unidad.port';
import {
  CALCULADORES_INDICADORES,
  type CalculadorIndicadores,
} from './ports/calculador-indicadores';
import { UnidadesConsumoService } from './services/unidades-consumo.service';
import { HistorialProgresoService } from './services/historial-progreso.service';
import { ConsultarHistoricoUseCase } from './use-cases/progreso/consultar-historico.use-case';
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
import { CalcularPuntajeProgresoUseCase } from './use-cases/progreso/calcular-puntaje-progreso.use-case';
import { CerrarUnidadTemporalUseCase } from './use-cases/progreso/cerrar-unidad-temporal.use-case';
import { ClasificarNivelProgresoUseCase } from './use-cases/progreso/clasificar-nivel-progreso.use-case';
import { ConsultarLogrosUseCase } from './use-cases/progreso/consultar-logros.use-case';
import { ConsultarResumenSeguimientoUseCase } from './use-cases/progreso/consultar-resumen-seguimiento.use-case';
import { ConsultarUltimoCierreUseCase } from './use-cases/progreso/consultar-ultimo-cierre.use-case';
import { EvaluarLogrosUseCase } from './use-cases/progreso/evaluar-logros.use-case';
import { GenerarRetroalimentacionUseCase } from './use-cases/progreso/generar-retroalimentacion.use-case';
import { EjecutarProcesoDiarioUseCase } from './use-cases/ejecutar-proceso-diario.use-case';
import { ProcesarRecalculoUseCase } from './use-cases/procesar-recalculo.use-case';
import { EvaluarInactividadUseCase } from './use-cases/evaluar-inactividad.use-case';

export const SeguimientoApplicationProviders = [
  UnidadesConsumoService,
  HistorialProgresoService,
  ConsultarHistoricoUseCase,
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
  CalcularPuntajeProgresoUseCase,
  ClasificarNivelProgresoUseCase,
  EvaluarLogrosUseCase,
  GenerarRetroalimentacionUseCase,
  CerrarUnidadTemporalUseCase,
  ConsultarLogrosUseCase,
  ConsultarUltimoCierreUseCase,
  ConsultarResumenSeguimientoUseCase,
  // RF-75: el cierre real reemplaza al adaptador que no cerraba nada.
  { provide: CierresUnidadPort, useExisting: CerrarUnidadTemporalUseCase },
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
      EvaluarLogrosUseCase,
      ActualizarVistaCohorteUsuarioUseCase,
    ],
  },
];
