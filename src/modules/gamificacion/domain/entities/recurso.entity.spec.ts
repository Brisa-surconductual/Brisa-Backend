import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { EstadoRecursoBrisa } from '../enums/estado-recurso-brisa.enum';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../enums/expresion-brisa.enum';
import { TipoRecursoBrisa } from '../enums/tipo-recurso-brisa.enum';
import { Recurso, type RecursoProps } from './recurso.entity';

const base: RecursoProps = {
  fechaCreacion: new Date(),
  fechaActualizacion: new Date(),
  idRecurso: 'r',
  tipo: TipoRecursoBrisa.ACCESORIO,
  etapa: null,
  expresion: null,
  nombre: 'Bufanda',
  usoSugerido: null,
  orden: 1,
  estado: EstadoRecursoBrisa.BORRADOR,
  idVersionPublicada: null,
};
const con = (cambios: Partial<RecursoProps>) => () =>
  new Recurso({ ...base, ...cambios });

describe('Recurso (RF-169)', () => {
  it('exige etapa, expresión y orden según el tipo', () => {
    expect(codigoDe(con({}))).toBeUndefined();
    expect(codigoDe(con({ orden: null }))).toBe('RECURSO_INCOHERENTE');
    expect(
      codigoDe(con({ tipo: TipoRecursoBrisa.IMAGEN_ETAPA, orden: null })),
    ).toBe('RECURSO_INCOHERENTE');
    expect(
      codigoDe(
        con({
          tipo: TipoRecursoBrisa.IMAGEN_ETAPA,
          orden: null,
          etapa: EtapaBrisa.SEMILLA,
        }),
      ),
    ).toBeUndefined();
    expect(
      codigoDe(
        con({
          tipo: TipoRecursoBrisa.RECURSO_DINAMICO_M06,
          orden: null,
          etapa: EtapaBrisa.BROTE,
        }),
      ),
    ).toBe('RECURSO_INCOHERENTE');
    expect(
      codigoDe(
        con({
          tipo: TipoRecursoBrisa.RECURSO_DINAMICO_M06,
          orden: null,
          etapa: EtapaBrisa.BROTE,
          expresion: ExpresionBrisa.ALEGRE,
        }),
      ),
    ).toBeUndefined();
  });
  it('no queda publicado sin versión', () => {
    expect(codigoDe(con({ estado: EstadoRecursoBrisa.PUBLICADO }))).toBe(
      'PUBLICACION_SIN_VERSION',
    );
  });
});
