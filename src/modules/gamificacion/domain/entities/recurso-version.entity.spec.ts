import { codigoDe } from './entidades-gamificacion.spec-helpers';
import {
  RecursoVersion,
  type RecursoVersionProps,
} from './recurso-version.entity';

const base: RecursoVersionProps = {
  idVersion: 'v',
  idRecurso: 'r',
  version: 1,
  claveObjeto: 'k',
  variantes: null,
  textoAlternativo: 'Bufanda',
  pesoKb: 40,
  creadoPor: 'u',
  fechaCreacion: new Date(),
};
const con = (cambios: Partial<RecursoVersionProps>) => () =>
  new RecursoVersion({ ...base, ...cambios });

describe('RecursoVersion (RF-169)', () => {
  it('valida versión, peso y texto alternativo', () => {
    expect(codigoDe(con({ textoAlternativo: null }))).toBeUndefined();
    expect(codigoDe(con({ version: 0 }))).toBe('VERSION_INVALIDA');
    expect(codigoDe(con({ pesoKb: 0 }))).toBe('PESO_INVALIDO');
    expect(codigoDe(con({ textoAlternativo: ' ' }))).toBe('TEXTO_VACIO');
  });
});
