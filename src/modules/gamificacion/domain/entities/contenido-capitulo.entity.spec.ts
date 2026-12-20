import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { EstadoCapitulo } from '../enums/estado-capitulo.enum';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../enums/expresion-brisa.enum';
import {
  ContenidoCapitulo,
  type ContenidoCapituloProps,
} from './contenido-capitulo.entity';

const completo: ContenidoCapituloProps = {
  fechaCreacion: new Date(),
  fechaActualizacion: new Date(),
  idContenido: 'k',
  idCapitulo: 'c',
  version: 1,
  estado: EstadoCapitulo.PUBLICADO,
  titulo: 'El puente',
  textoHistoria: 'Texto',
  mensajeTerapeutico: 'Mensaje',
  etapa: EtapaBrisa.BROTE,
  expresion: ExpresionBrisa.TRANQUILA,
  accesorios: [],
  idVersionEscenario: 'e',
  creadoPor: 'u',
  fechaPublicacion: new Date(),
};
const con = (cambios: Partial<ContenidoCapituloProps>) => () =>
  new ContenidoCapitulo({ ...completo, ...cambios });

describe('ContenidoCapitulo (RF-114)', () => {
  it('publica solo con todo lo obligatorio', () => {
    expect(codigoDe(con({}))).toBeUndefined();
    expect(codigoDe(con({ textoHistoria: '  ' }))).toBe('CONTENIDO_INCOMPLETO');
    expect(codigoDe(con({ etapa: null }))).toBe('CONTENIDO_INCOMPLETO');
    expect(codigoDe(con({ idVersionEscenario: null }))).toBe(
      'CONTENIDO_INCOMPLETO',
    );
  });
  it('permite un borrador incompleto', () => {
    expect(
      codigoDe(
        con({
          estado: EstadoCapitulo.BORRADOR,
          titulo: null,
          fechaPublicacion: null,
        }),
      ),
    ).toBeUndefined();
  });
  it('exige una versión positiva', () => {
    expect(codigoDe(con({ version: 0 }))).toBe('VERSION_INVALIDA');
  });
});
