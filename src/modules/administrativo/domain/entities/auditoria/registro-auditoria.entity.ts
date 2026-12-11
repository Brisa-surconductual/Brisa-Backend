import type { AccionAdministrativa } from '../../enums/accion-administrativa.enum';
import type { EstadoAccion } from '../../enums/estado-accion.enum';
import type { ModalidadAccesoIndividual } from '../../enums/modalidad-acceso-individual.enum';
import type { SeveridadAuditoria } from '../../enums/severidad-auditoria.enum';
import type { DetalleAuditoria } from '../../results/accion-auditable';
import type { ContextoAuditoria } from '../../results/contexto-auditoria';

/** Registro inmutable de la bitácora de auditoría administrativa (RF-123). */
export interface RegistroAuditoria extends ContextoAuditoria {
  id_auditoria: string;
  accion: AccionAdministrativa;
  recurso_afectado: string;
  id_recurso: string | null;
  marca_temporal: string;
  estado_accion: EstadoAccion;
  /** `modalidad`: RF-04, en las consultas individuales. */
  detalle?: DetalleAuditoria & { modalidad?: ModalidadAccesoIndividual };
  severidad?: SeveridadAuditoria;
  id_participante?: string | null;
}
