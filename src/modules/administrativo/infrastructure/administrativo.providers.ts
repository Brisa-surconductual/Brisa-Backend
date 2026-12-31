import { CohorteParticipantePort } from '../../../shared/application/ports/cohorte-participante.port';
import { PrismaCohorteParticipanteAdapter } from '../../../shared/infrastructure/persistence/prisma-cohorte-participante.adapter';
import type { Provider } from '@nestjs/common';
import { GestionContenidoInfrastructureProviders } from './gestion-contenido.providers';
import {
  BitacoraRepository,
  ColaAuditoriaPort,
} from '../application/ports/auditoria.port';
import { EvolucionSeguimientoPort } from '../application/ports/evolucion-seguimiento.port';
import { fuenteAgregadaNoDisponible } from '../application/ports/fuente-vista-agregada.port';
import { NarrativaAgregadaPort } from '../application/ports/narrativa-agregada.port';
import { NarrativaIndividualPort } from '../application/ports/narrativa-individual.port';
import { NotificacionesAgregadasPort } from '../application/ports/notificaciones-agregadas.port';
import { NotificacionesIndividualPort } from '../application/ports/notificaciones-individual.port';
import { ParametrosNotificacionPort } from '../application/ports/parametros-notificacion.port';
import { SeguimientoAgregadoPort } from '../application/ports/seguimiento-agregado.port';
import { SeguimientoIndividualPort } from '../application/ports/seguimiento-individual.port';
import { UmbralesSeguimientoPort } from '../application/ports/umbrales-seguimiento.port';
import { DiarioAdministrativoRepository } from '../domain/repositories/diario-administrativo.repository';
import { CohortesRepository } from '../domain/repositories/cohortes.repository';
import { ConfiguracionAccesoIndividualRepository } from '../domain/repositories/configuracion-acceso-individual.repository';
import { ParticipantesCohorteRepository } from '../domain/repositories/participantes-cohorte.repository';
import { AlertasGestionRepository } from '../domain/repositories/alertas-gestion.repository';
import { PermisosIndividualesRepository } from '../domain/repositories/permisos-individuales.repository';
import { SeguimientoIndividualRepository } from '../domain/repositories/seguimiento-individual.repository';
import { VistasAgregadasRepository } from '../domain/repositories/vistas-agregadas.repository';
import { BullMqAuditoriaAdapter } from './messaging/bullmq-auditoria.adapter';
import { MockNarrativaIndividualAdapter } from './narrativa/mock-narrativa-individual.adapter';
import { MockNotificacionesIndividualAdapter } from './notificaciones/mock-notificaciones-individual.adapter';
import { M07ParametrosNotificacionAdapter } from './notificaciones/m07-parametros-notificacion.adapter';
import { TrazabilidadNotificacionesPort } from '../application/ports/trazabilidad-notificaciones.port';
import { M07TrazabilidadNotificacionesAdapter } from './notificaciones/m07-trazabilidad-notificaciones.adapter';
import { PrismaAlertasGestionRepository } from './persistence/prisma-alertas-gestion.repository';
import { PrismaBitacoraRepository } from './persistence/prisma-bitacora.repository';
import { PrismaDiarioAdministrativoRepository } from './persistence/prisma-diario-administrativo.repository';
import { PrismaCohortesRepository } from './persistence/prisma-cohortes.repository';
import { PrismaConfiguracionAccesoIndividualRepository } from './persistence/prisma-configuracion-acceso-individual.repository';
import { PrismaParticipantesCohorteRepository } from './persistence/prisma-participantes-cohorte.repository';
import { PrismaPermisosIndividualesRepository } from './persistence/prisma-permisos-individuales.repository';
import { PrismaSeguimientoIndividualRepository } from './persistence/prisma-seguimiento-individual.repository';
import { PrismaVistasAgregadasRepository } from './persistence/prisma-vistas-agregadas.repository';
import { EvolucionSeguimientoAdapter } from './seguimiento/evolucion-seguimiento.adapter';
import { SeguimientoAgregadoAdapter } from './seguimiento/seguimiento-agregado.adapter';
import { SeguimientoIndividualAdapter } from './seguimiento/seguimiento-individual.adapter';
import { UmbralesSeguimientoAdapter } from './seguimiento/umbrales-seguimiento.adapter';

/** Liga los puertos de dominio y aplicación con sus implementaciones concretas. */
export const AdministrativoInfrastructureProviders: Provider[] = [
  {
    provide: CohorteParticipantePort,
    useClass: PrismaCohorteParticipanteAdapter,
  },
  ...GestionContenidoInfrastructureProviders,
  { provide: BitacoraRepository, useClass: PrismaBitacoraRepository },
  { provide: CohortesRepository, useClass: PrismaCohortesRepository },
  {
    provide: ConfiguracionAccesoIndividualRepository,
    useClass: PrismaConfiguracionAccesoIndividualRepository,
  },
  {
    provide: DiarioAdministrativoRepository,
    useClass: PrismaDiarioAdministrativoRepository,
  },
  {
    provide: ParticipantesCohorteRepository,
    useClass: PrismaParticipantesCohorteRepository,
  },
  {
    provide: PermisosIndividualesRepository,
    useClass: PrismaPermisosIndividualesRepository,
  },
  {
    provide: AlertasGestionRepository,
    useClass: PrismaAlertasGestionRepository,
  },
  {
    provide: SeguimientoIndividualRepository,
    useClass: PrismaSeguimientoIndividualRepository,
  },
  {
    provide: SeguimientoIndividualPort,
    useClass: SeguimientoIndividualAdapter,
  },
  {
    provide: NarrativaIndividualPort,
    // Reemplazar por el adaptador real cuando M06 publique RF-116.
    useClass: MockNarrativaIndividualAdapter,
  },
  {
    provide: NotificacionesIndividualPort,
    // Reemplazar por el adaptador real cuando M07 publique RF-98 / RF-100.
    useClass: MockNotificacionesIndividualAdapter,
  },
  {
    provide: UmbralesSeguimientoPort,
    useClass: UmbralesSeguimientoAdapter,
  },
  {
    provide: ParametrosNotificacionPort,
    // M07: límite diario, intervalo y franjas (RF-87 a RF-89).
    useClass: M07ParametrosNotificacionAdapter,
  },
  {
    provide: TrazabilidadNotificacionesPort,
    // M07: totales del historial de envíos (RF-165).
    useClass: M07TrazabilidadNotificacionesAdapter,
  },
  {
    provide: VistasAgregadasRepository,
    useClass: PrismaVistasAgregadasRepository,
  },
  { provide: ColaAuditoriaPort, useClass: BullMqAuditoriaAdapter },
  {
    provide: EvolucionSeguimientoPort,
    useClass: EvolucionSeguimientoAdapter,
  },
  {
    provide: SeguimientoAgregadoPort,
    useClass: SeguimientoAgregadoAdapter,
  },
  {
    provide: NarrativaAgregadaPort,
    // Sustituir con el proveedor de M06 cuando se integre RF-117.
    useValue: {
      obtener: (id: string) => Promise.resolve(fuenteAgregadaNoDisponible(id)),
    } satisfies NarrativaAgregadaPort,
  },
  {
    provide: NotificacionesAgregadasPort,
    // Sustituir con el proveedor de M07 cuando se integre RF-101.
    useValue: {
      obtener: (id: string) => Promise.resolve(fuenteAgregadaNoDisponible(id)),
    } satisfies NotificacionesAgregadasPort,
  },
];
