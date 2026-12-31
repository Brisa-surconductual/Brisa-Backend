import type { Provider } from '@nestjs/common';
import { ConsultarTrazabilidadNotificacionesUseCase } from './use-cases/consultar-trazabilidad-notificaciones.use-case';
import { ConsultarHistorialBrisaUseCase } from './use-cases/seguimiento-individual/consultar-historial-brisa.use-case';
import { ConsultarHistorialNarrativoUseCase } from './use-cases/seguimiento-individual/consultar-historial-narrativo.use-case';
import { AuditoriaService } from './services/auditoria.service';
import { ActualizarParametroNotificacionUseCase } from './use-cases/configuracion/actualizar-parametro-notificacion.use-case';
import { ActualizarUmbralUseCase } from './use-cases/configuracion/actualizar-umbral.use-case';
import { ListarIndicadoresParticipantesUseCase } from './use-cases/listado-indicadores/listar-indicadores-participantes.use-case';
import { ConsultarParametrosNotificacionUseCase } from './use-cases/configuracion/consultar-parametros-notificacion.use-case';
import { ConsultarUmbralesUseCase } from './use-cases/configuracion/consultar-umbrales.use-case';
import { CompararCohortesUseCase } from './use-cases/comparar-cohortes.use-case';
import { ConsultarVistasFiltradasUseCase } from './use-cases/consultar-vistas-filtradas.use-case';
import { SeguimientoIndividualService } from './services/seguimiento-individual.service';
import { ListarAlertasPendientesUseCase } from './use-cases/gestion-alertas/listar-alertas-pendientes.use-case';
import { MarcarAlertaAtendidaUseCase } from './use-cases/gestion-alertas/marcar-alerta-atendida.use-case';
import { ConsultarHistorialAlertasUseCase } from './use-cases/seguimiento-individual/consultar-historial-alertas.use-case';
import { ConsultarInteraccionNotificacionesUseCase } from './use-cases/seguimiento-individual/consultar-interaccion-notificaciones.use-case';
import { ConsultarPerfilSeguimientoUseCase } from './use-cases/seguimiento-individual/consultar-perfil-seguimiento.use-case';
import { ConsultarProgresionNarrativaUseCase } from './use-cases/seguimiento-individual/consultar-progresion-narrativa.use-case';
import { ExportarSeguimientoIndividualUseCase } from './use-cases/seguimiento-individual/exportar-seguimiento-individual.use-case';
import { ConsultarDiarioAdministrativoUseCase } from './use-cases/consultar-diario-administrativo.use-case';
import { ConsultarBitacoraUseCase } from './use-cases/consultar-bitacora.use-case';
import { ConsultarCohortesUseCase } from './use-cases/consultar-cohortes.use-case';
import { ConsultarDashboardPrincipalUseCase } from './use-cases/consultar-dashboard-principal.use-case';
import { ConsultarEvolucionTemporalUseCase } from './use-cases/consultar-evolucion-temporal.use-case';
import { ConsultarVistaAgregadaUseCase } from './use-cases/consultar-vista-agregada.use-case';
import { ConsultarVistaConductualUseCase } from './use-cases/consultar-vista-conductual.use-case';
import { ConsultarVistaNarrativaUseCase } from './use-cases/consultar-vista-narrativa.use-case';
import { ConsultarVistaNotificacionesUseCase } from './use-cases/consultar-vista-notificaciones.use-case';
import { ExportarIndicadoresCohorteUseCase } from './use-cases/exportar-indicadores-cohorte.use-case';
import { GestionarContenidoNarrativoUseCase } from './use-cases/gestionar-contenido-narrativo.use-case';
import { GestionarMensajesNotificacionUseCase } from './use-cases/gestionar-mensajes-notificacion.use-case';
import { GestionarCohortesUseCase } from './use-cases/gestionar-cohortes.use-case';
import { GestionarParticipantesCohorteUseCase } from './use-cases/gestionar-participantes-cohorte.use-case';
import { ListarBeneficiariosPermisoUseCase } from './use-cases/permisos-individuales/listar-beneficiarios-permiso.use-case';
import { ListarPermisosIndividualesUseCase } from './use-cases/permisos-individuales/listar-permisos-individuales.use-case';
import { OtorgarPermisoIndividualUseCase } from './use-cases/permisos-individuales/otorgar-permiso-individual.use-case';
import { RevocarPermisoIndividualUseCase } from './use-cases/permisos-individuales/revocar-permiso-individual.use-case';
import { CambiarModalidadAccesoUseCase } from './use-cases/acceso-individual/cambiar-modalidad-acceso.use-case';
import { ConsultarModalidadAccesoUseCase } from './use-cases/acceso-individual/consultar-modalidad-acceso.use-case';
import { VerificarAccesoIndividualUseCase } from './use-cases/acceso-individual/verificar-acceso-individual.use-case';

export const AdministrativoApplicationProviders: Provider[] = [
  AuditoriaService,
  ConsultarUmbralesUseCase,
  ActualizarUmbralUseCase,
  ConsultarParametrosNotificacionUseCase,
  ActualizarParametroNotificacionUseCase,
  ListarIndicadoresParticipantesUseCase,
  CompararCohortesUseCase,
  ConsultarVistasFiltradasUseCase,
  SeguimientoIndividualService,
  MarcarAlertaAtendidaUseCase,
  ListarAlertasPendientesUseCase,
  ConsultarHistorialAlertasUseCase,
  ConsultarPerfilSeguimientoUseCase,
  ConsultarProgresionNarrativaUseCase,
  ConsultarHistorialNarrativoUseCase,
  ConsultarHistorialBrisaUseCase,
  ExportarSeguimientoIndividualUseCase,
  ConsultarInteraccionNotificacionesUseCase,
  ConsultarBitacoraUseCase,
  ConsultarDiarioAdministrativoUseCase,
  ConsultarCohortesUseCase,
  ConsultarDashboardPrincipalUseCase,
  ConsultarEvolucionTemporalUseCase,
  ConsultarVistaAgregadaUseCase,
  ConsultarVistaConductualUseCase,
  ConsultarVistaNarrativaUseCase,
  ConsultarVistaNotificacionesUseCase,
  ConsultarTrazabilidadNotificacionesUseCase,
  ExportarIndicadoresCohorteUseCase,
  GestionarCohortesUseCase,
  GestionarContenidoNarrativoUseCase,
  GestionarMensajesNotificacionUseCase,
  GestionarParticipantesCohorteUseCase,
  ListarBeneficiariosPermisoUseCase,
  ListarPermisosIndividualesUseCase,
  OtorgarPermisoIndividualUseCase,
  RevocarPermisoIndividualUseCase,
  ConsultarModalidadAccesoUseCase,
  CambiarModalidadAccesoUseCase,
  VerificarAccesoIndividualUseCase,
];
