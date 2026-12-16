import { ColaRecalculoRepository } from '../application/ports/cola-recalculo.repository';
import { PrismaColaRecalculoRepository } from './persistence/prisma-cola-recalculo.repository';
import { ProcesoProgramadoRepository } from '../application/ports/proceso-programado.repository';
import { PrismaProcesoProgramadoRepository } from './persistence/prisma-proceso-programado.repository';
import { ConsumoRepository } from '../application/ports/consumo.repository';
import { VistaCohortePort } from '../application/ports/vista-cohorte.port';
import { ConsultaSeguimientoParticipantesPort } from '../application/ports/consulta-seguimiento-participantes.port';
import { IndicadoresClinicosRepository } from '../application/ports/indicadores-clinicos.repository';
import { ParametrosVigentesPort } from '../application/ports/parametros-vigentes.port';
import { ParametrosSeguimientoRepository } from '../domain/repositories/parametros-seguimiento.repository';
import { RecalculoCron } from './cron/recalculo.cron';
import { ProcesoDiarioCron } from './cron/proceso-diario.cron';
import { PrismaVistaCohorteRepository } from './persistence/prisma-vista-cohorte.repository';
import { PrismaConsultaSeguimientoParticipantesRepository } from './persistence/prisma-consulta-seguimiento-participantes.repository';
import { AdherenciaRepository } from '../application/ports/adherencia.repository';
import {
  FuenteDiarioPort,
  ProgresionNarrativaPort,
  SesionesProgramadasPort,
  TasaAperturaPort,
} from '../application/ports/fuentes-adherencia.port';
import {
  FuenteDiarioRf51Adapter,
  ProgresionNarrativaNoDisponibleAdapter,
  SesionesProgramadasCronogramaAdapter,
  TasaAperturaNoDisponibleAdapter,
} from './integration/fuentes-adherencia.adapter';
import { PrismaAdherenciaRepository } from './persistence/prisma-adherencia.repository';
import { PrismaConsumoRepository } from './persistence/prisma-consumo.repository';
import { PrismaIndicadoresClinicosRepository } from './persistence/prisma-indicadores-clinicos.repository';
import { PrismaParametrosSeguimientoRepository } from './persistence/prisma-parametros-seguimiento.repository';
import { ConsolidacionChatPort } from '../application/ports/consolidacion-chat.port';
import { ConsolidacionDiarioPort } from '../application/ports/consolidacion-diario.port';
import { ConsolidarEntradasDiarioCron } from './cron/consolidar-entradas-diario.cron';
import { PrismaConsolidacionDiarioRepository } from './persistence/prisma-consolidacion-diario.repository';
import { SesionFinalizadaListener } from './messaging/sesion-finalizada.listener';
import { SosActivadoListener } from './messaging/sos-activado.listener';
import { VariableRegistradaListener } from './messaging/variable-registrada.listener';
import { PrismaConsolidacionChatRepository } from './persistence/prisma-consolidacion-chat.repository';
import { InactividadRepository } from '../application/ports/inactividad.repository';
import { PrismaInactividadRepository } from './persistence/prisma-inactividad.repository';
import { EvaluarInactividadCron } from './cron/evaluar-inactividad.cron';

import {
  InteraccionesGamificacionPort,
  InteraccionesUsuarioPort,
} from '../application/ports/interacciones-usuario.port';
import { ProgresoRepository } from '../application/ports/progreso.repository';
import { HistorialProgresoRepository } from '../application/ports/historial-progreso.repository';
import { PrismaHistorialProgresoRepository } from './persistence/prisma-historial-progreso.repository';
import { ResumenSeguimientoRepository } from '../application/ports/resumen-seguimiento.repository';
import { RachaRepository } from '../application/ports/racha.repository';
import { SenalesRachaPort } from '../application/ports/senales-racha.port';
import { InteraccionesGamificacionNoDisponibleAdapter } from './integration/interacciones-gamificacion.adapter';
import { PrismaInteraccionesUsuarioRepository } from './persistence/prisma-interacciones-usuario.repository';
import { PrismaProgresoRepository } from './persistence/prisma-progreso.repository';
import { PrismaResumenSeguimientoRepository } from './persistence/prisma-resumen-seguimiento.repository';
import { PrismaRachaRepository } from './persistence/prisma-racha.repository';
import { PrismaSenalesRachaRepository } from './persistence/prisma-senales-racha.repository';

export const SeguimientoInfrastructureProviders = [
  { provide: ProgresoRepository, useClass: PrismaProgresoRepository },
  {
    provide: HistorialProgresoRepository,
    useClass: PrismaHistorialProgresoRepository,
  },
  {
    provide: ResumenSeguimientoRepository,
    useClass: PrismaResumenSeguimientoRepository,
  },
  { provide: RachaRepository, useClass: PrismaRachaRepository },
  { provide: SenalesRachaPort, useClass: PrismaSenalesRachaRepository },
  {
    provide: InteraccionesUsuarioPort,
    useClass: PrismaInteraccionesUsuarioRepository,
  },
  {
    provide: InteraccionesGamificacionPort,
    useClass: InteraccionesGamificacionNoDisponibleAdapter,
  },
  { provide: InactividadRepository, useClass: PrismaInactividadRepository },
  EvaluarInactividadCron,
  { provide: ColaRecalculoRepository, useClass: PrismaColaRecalculoRepository },
  {
    provide: ProcesoProgramadoRepository,
    useClass: PrismaProcesoProgramadoRepository,
  },
  { provide: ConsumoRepository, useClass: PrismaConsumoRepository },
  {
    provide: IndicadoresClinicosRepository,
    useClass: PrismaIndicadoresClinicosRepository,
  },
  { provide: VistaCohortePort, useClass: PrismaVistaCohorteRepository },
  {
    provide: ConsultaSeguimientoParticipantesPort,
    useClass: PrismaConsultaSeguimientoParticipantesRepository,
  },
  { provide: AdherenciaRepository, useClass: PrismaAdherenciaRepository },
  { provide: FuenteDiarioPort, useClass: FuenteDiarioRf51Adapter },
  {
    provide: SesionesProgramadasPort,
    useClass: SesionesProgramadasCronogramaAdapter,
  },
  {
    provide: ProgresionNarrativaPort,
    useClass: ProgresionNarrativaNoDisponibleAdapter,
  },
  { provide: TasaAperturaPort, useClass: TasaAperturaNoDisponibleAdapter },
  {
    provide: ConsolidacionChatPort,
    useClass: PrismaConsolidacionChatRepository,
  },
  {
    provide: ConsolidacionDiarioPort,
    useClass: PrismaConsolidacionDiarioRepository,
  },
  PrismaParametrosSeguimientoRepository,
  {
    provide: ParametrosSeguimientoRepository,
    useExisting: PrismaParametrosSeguimientoRepository,
  },
  {
    provide: ParametrosVigentesPort,
    useExisting: PrismaParametrosSeguimientoRepository,
  },
  RecalculoCron,
  ProcesoDiarioCron,
  ConsolidarEntradasDiarioCron,
  SesionFinalizadaListener,
  SosActivadoListener,
  VariableRegistradaListener,
];
