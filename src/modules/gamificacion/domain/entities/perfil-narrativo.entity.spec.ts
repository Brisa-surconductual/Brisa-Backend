import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { EstadoPerfil } from '../enums/estado-perfil.enum';
import { EtapaBrisa, ordenEtapa } from '../enums/etapa-brisa.enum';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';
import {
  PerfilNarrativo,
  type PerfilNarrativoProps,
} from './perfil-narrativo.entity';

const base: PerfilNarrativoProps = {
  fechaActualizacion: new Date(),
  idPerfil: 'p',
  idUsuario: 'u',
  estado: EstadoPerfil.ACTIVO,
  fase: FaseNarrativa.INICIO,
  idCapituloActivo: null,
  etapa: EtapaBrisa.SEMILLA,
  desfaseUnidades: 0,
  fechaInicializacion: new Date(),
  fechaGraduacion: null,
};
const con = (cambios: Partial<PerfilNarrativoProps>) => () =>
  new PerfilNarrativo({ ...base, ...cambios });

describe('PerfilNarrativo (RF-104)', () => {
  it('puede no tener capítulo activo', () => {
    expect(codigoDe(con({}))).toBeUndefined();
  });
  it('sin capítulo solo admite la fase inicial y la semilla', () => {
    expect(codigoDe(con({ fase: FaseNarrativa.CIERRE }))).toBe(
      'PERFIL_SIN_CAPITULO_INCOHERENTE',
    );
    expect(codigoDe(con({ etapa: EtapaBrisa.BROTE }))).toBe(
      'PERFIL_SIN_CAPITULO_INCOHERENTE',
    );
  });
  it('rechaza un desfase negativo', () => {
    expect(codigoDe(con({ desfaseUnidades: -1 }))).toBe('DESFASE_INVALIDO');
  });
  it('liga la graduación con su fecha', () => {
    expect(codigoDe(con({ estado: EstadoPerfil.GRADUADO }))).toBe(
      'GRADUACION_INCOHERENTE',
    );
    expect(codigoDe(con({ fechaGraduacion: new Date() }))).toBe(
      'GRADUACION_INCOHERENTE',
    );
  });
  it('ordena las etapas de semilla a floración', () => {
    const ordenes = Object.values(EtapaBrisa).map(ordenEtapa);
    expect(ordenes).toEqual([1, 2, 3, 4, 5]);
    expect(ordenEtapa(EtapaBrisa.BROTE)).toBeLessThan(
      ordenEtapa(EtapaBrisa.FLORACION),
    );
  });
});
