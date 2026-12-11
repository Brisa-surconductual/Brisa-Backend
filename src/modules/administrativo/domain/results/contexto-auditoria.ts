import type { ModalidadAccesoIndividual } from '../enums/modalidad-acceso-individual.enum';

/** Quién y desde dónde ejecuta una acción administrativa auditada (RF-123). */
export interface ContextoAuditoria {
  idUsuario: string | null;
  idSesion: string | null;
  direccionIp: string;
  /** RF-04: modalidad con la que se autorizó una consulta individual. */
  modalidadAcceso?: ModalidadAccesoIndividual;
}
