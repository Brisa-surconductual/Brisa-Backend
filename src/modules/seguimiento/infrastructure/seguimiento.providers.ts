import { ConsumoRepository } from '../application/ports/consumo.repository';
import { VistaCohortePort } from '../application/ports/vista-cohorte.port';
import { ConsultaSeguimientoParticipantesPort } from '../application/ports/consulta-seguimiento-participantes.port';
import { IndicadoresClinicosRepository } from '../application/ports/indicadores-clinicos.repository';
import { ParametrosVigentesPort } from '../application/ports/parametros-vigentes.port';
import { ParametrosSeguimientoRepository } from '../domain/repositories/parametros-seguimiento.repository';
import { RecalcularConsumoCron } from './cron/recalcular-consumo.cron';
import { RecalcularIndicadoresClinicosCron } from './cron/recalcular-indicadores-clinicos.cron';
import { RecalcularAdherenciaCron } from './cron/recalcular-adherencia.cron';
import { ActualizarVistaCohorteCron } from './cron/actualizar-vista-cohorte.cron';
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
import { BarridoSesionesChatCron } from './cron/barrido-sesiones-chat.cron';
import { SesionFinalizadaListener } from './messaging/sesion-finalizada.listener';
import { SosActivadoListener } from './messaging/sos-activado.listener';
import { VariableRegistradaListener } from './messaging/variable-registrada.listener';
import { PrismaConsolidacionChatRepository } from './persistence/prisma-consolidacion-chat.repository';

export const SeguimientoInfrastructureProviders = [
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
  RecalcularConsumoCron,
  RecalcularIndicadoresClinicosCron,
  ActualizarVistaCohorteCron,
  RecalcularAdherenciaCron,
  BarridoSesionesChatCron,
  ConsolidarEntradasDiarioCron,
  SesionFinalizadaListener,
  SosActivadoListener,
  VariableRegistradaListener,
];
