import { GestionBaseCronogramaController } from './gestion-base-cronograma.controller';
import { CronogramaController } from './cronograma.controller';
import { HistoriaUnidadController } from './historia-unidad.controller';
import { ContenidoVigenteController } from './contenido-vigente.controller';
import { ContenidoVigenteAdministrativoController } from './contenido-vigente-administrativo.controller';
import { InformacionTemporalController } from './informacion-temporal.controller';
import { UbicacionesTemporalesParticipantesController } from './ubicaciones-temporales-participantes.controller';

export const CronogramaPresentationProviders = [
  GestionBaseCronogramaController,
  CronogramaController,
  HistoriaUnidadController,
  ContenidoVigenteController,
  ContenidoVigenteAdministrativoController,
  InformacionTemporalController,
  UbicacionesTemporalesParticipantesController,
];
