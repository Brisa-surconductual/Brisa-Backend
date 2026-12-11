/** RF-04: modalidad global de acceso a la información individual. */
export const ModalidadAccesoIndividual = {
  ABIERTA: 'ABIERTA',
  POR_PERMISO: 'POR_PERMISO',
} as const;

export type ModalidadAccesoIndividual =
  (typeof ModalidadAccesoIndividual)[keyof typeof ModalidadAccesoIndividual];
