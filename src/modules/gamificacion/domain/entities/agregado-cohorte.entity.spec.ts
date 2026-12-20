import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { EstadoAgregacion } from '../enums/estado-agregacion.enum';
import {
  AgregadoCohorte,
  type AgregadoCohorteProps,
} from './agregado-cohorte.entity';

const base: AgregadoCohorteProps = {
  idCohorte: 'c',
  idUnidadTemporal: null,
  totalUsuarios: 10,
  porFase: [],
  totalProgramaCompletado: 2,
  totalConLogros: 3,
  totalLogros: 8,
  fechaActualizacion: new Date(),
  estado: EstadoAgregacion.ACTUALIZADO,
};
const con = (cambios: Partial<AgregadoCohorteProps>) => () =>
  new AgregadoCohorte({ ...base, ...cambios });

describe('AgregadoCohorte (RF-117)', () => {
  it('mantiene totales coherentes', () => {
    expect(codigoDe(con({}))).toBeUndefined();
    expect(codigoDe(con({ totalLogros: -1 }))).toBe('TOTAL_INVALIDO');
    expect(codigoDe(con({ totalConLogros: 11 }))).toBe('TOTAL_INVALIDO');
    expect(codigoDe(con({ totalProgramaCompletado: 11 }))).toBe(
      'TOTAL_INVALIDO',
    );
  });
});
