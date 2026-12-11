import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { ModalidadAccesoIndividual } from '../enums/modalidad-acceso-individual.enum';

export type DecisionAccesoIndividual =
  'PERMITIDO' | 'REQUIERE_PERMISO' | 'DENEGADO';

/**
 * RF-04: el COORDINADOR_PSI accede siempre; el ADMINISTRATIVO depende de la
 * modalidad vigente; cualquier otro rol nunca.
 */
export function decidirAccesoIndividual(
  rol: Rol,
  modalidad: ModalidadAccesoIndividual,
): DecisionAccesoIndividual {
  if (rol === Rol.COORDINADOR_PSI) return 'PERMITIDO';
  if (rol !== Rol.ADMINISTRATIVO) return 'DENEGADO';
  return modalidad === ModalidadAccesoIndividual.ABIERTA
    ? 'PERMITIDO'
    : 'REQUIERE_PERMISO';
}
