import type { Provider, Type } from '@nestjs/common';
import {
  HistorialBrisaController,
  HistorialNarrativoController,
} from './controllers/seguimiento-individual/historial-narrativo.controller';
import { TrazabilidadNotificacionesController } from './controllers/trazabilidad-notificaciones.controller';
import { RolesGuard } from '../../../shared/presentation/guards/role-guard';
import { ConfiguracionAccesoIndividualController } from './controllers/acceso-individual/configuracion-acceso-individual.controller';
import { DiarioAdministrativoController } from './controllers/diario-administrativo.controller';
import { BitacoraController } from './controllers/bitacora.controller';
import { ContenidoNarrativoController } from './controllers/contenido-narrativo.controller';
import { MensajesNotificacionController } from './controllers/mensajes-notificacion.controller';
import { CohortesController } from './controllers/cohortes.controller';
import { ConfiguracionNotificacionesController } from './controllers/configuracion/configuracion-notificaciones.controller';
import { ConfiguracionUmbralesController } from './controllers/configuracion/configuracion-umbrales.controller';
import { DashboardPrincipalController } from './controllers/dashboard-principal.controller';
import { EvolucionTemporalController } from './controllers/evolucion-temporal.controller';
import { ExportacionCsvCohorteController } from './controllers/exportacion-csv-cohorte.controller';
import { GestionAlertasController } from './controllers/gestion-alertas/gestion-alertas.controller';
import { IndicadoresParticipantesController } from './controllers/listado-indicadores/indicadores-participantes.controller';
import { ParticipantesCohorteController } from './controllers/participantes-cohorte.controller';
import { PermisosIndividualesController } from './controllers/permisos-individuales/permisos-individuales.controller';
import { ExportacionIndividualController } from './controllers/seguimiento-individual/exportacion-individual.controller';
import { InteraccionNotificacionesController } from './controllers/seguimiento-individual/interaccion-notificaciones.controller';
import { ProgresionNarrativaController } from './controllers/seguimiento-individual/progresion-narrativa.controller';
import { SeguimientoIndividualController } from './controllers/seguimiento-individual/seguimiento-individual.controller';
import { VistaConductualController } from './controllers/vista-conductual.controller';
import { VistasAgregadasController } from './controllers/vistas-agregadas.controller';
import { AuditarAccesoExportacionCsvFilter } from './filters/auditar-acceso-exportacion-csv.filter';
import { DiarioAdministrativoGuard } from './guards/diario-administrativo.guard';
import { AccesoBitacoraGuard } from './guards/acceso-bitacora.guard';
import { PermisoIndividualGuard } from './guards/permiso-individual.guard';
import { ConfiguracionSoloGlobalInterceptor } from './interceptors/configuracion-solo-global.interceptor';

/** Endpoints HTTP del módulo administrativo. */
export const AdministrativoPresentationControllers: Type[] = [
  BitacoraController,
  DiarioAdministrativoController,
  CohortesController,
  ConfiguracionUmbralesController,
  ConfiguracionNotificacionesController,
  ContenidoNarrativoController,
  MensajesNotificacionController,
  TrazabilidadNotificacionesController,
  DashboardPrincipalController,
  EvolucionTemporalController,
  ExportacionCsvCohorteController,
  GestionAlertasController,
  IndicadoresParticipantesController,
  ParticipantesCohorteController,
  PermisosIndividualesController,
  ConfiguracionAccesoIndividualController,
  SeguimientoIndividualController,
  ProgresionNarrativaController,
  HistorialNarrativoController,
  HistorialBrisaController,
  InteraccionNotificacionesController,
  ExportacionIndividualController,
  VistaConductualController,
  VistasAgregadasController,
];

/** Guards y filtros que los controladores resuelven por inyección. */
export const AdministrativoPresentationProviders: Provider[] = [
  AccesoBitacoraGuard,
  DiarioAdministrativoGuard,
  AuditarAccesoExportacionCsvFilter,
  ConfiguracionSoloGlobalInterceptor,
  PermisoIndividualGuard,
  RolesGuard,
];
