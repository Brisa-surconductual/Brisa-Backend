import type { ModalidadAccesoIndividual } from '../enums/modalidad-acceso-individual.enum';

/** Modalidad vigente y su último cambio (RF-04). */
export interface ConfiguracionAccesoIndividual {
  modalidad: ModalidadAccesoIndividual;
  fecha_actualizacion: Date;
  /** `null` mientras nadie la haya cambiado. */
  correo_actualizador: string | null;
}
