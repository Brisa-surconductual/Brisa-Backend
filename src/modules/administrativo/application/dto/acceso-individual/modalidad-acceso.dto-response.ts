import type { ModalidadAccesoIndividual } from '../../../domain/enums/modalidad-acceso-individual.enum';

export interface ModalidadAccesoDtoResponse {
  modalidad: ModalidadAccesoIndividual;
  fecha_actualizacion: string;
  /** Correo del coordinador; `null` antes del primer cambio. */
  actualizado_por: string | null;
}

export interface CambioModalidadAccesoDtoResponse {
  modalidad: ModalidadAccesoIndividual;
  modalidad_anterior: ModalidadAccesoIndividual;
  cambio: boolean;
  fecha_actualizacion: string;
}
