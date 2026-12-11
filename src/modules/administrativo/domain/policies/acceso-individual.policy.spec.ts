import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { ModalidadAccesoIndividual } from '../enums/modalidad-acceso-individual.enum';
import { decidirAccesoIndividual } from './acceso-individual.policy';

const { ABIERTA, POR_PERMISO } = ModalidadAccesoIndividual;

describe('AccesoIndividualPolicy (RF-04)', () => {
  it.each([
    [Rol.ADMINISTRATIVO, ABIERTA, 'PERMITIDO'],
    [Rol.ADMINISTRATIVO, POR_PERMISO, 'REQUIERE_PERMISO'],
    [Rol.COORDINADOR_PSI, ABIERTA, 'PERMITIDO'],
    [Rol.COORDINADOR_PSI, POR_PERMISO, 'PERMITIDO'],
    [Rol.ESTUDIANTE, ABIERTA, 'DENEGADO'],
    [Rol.ESTUDIANTE, POR_PERMISO, 'DENEGADO'],
  ])('%s en %s: %s', (rol, modalidad, esperado) => {
    expect(decidirAccesoIndividual(rol, modalidad)).toBe(esperado);
  });

  it('deniega un rol desconocido', () => {
    expect(decidirAccesoIndividual('OTRO' as Rol, ABIERTA)).toBe('DENEGADO');
  });
});
