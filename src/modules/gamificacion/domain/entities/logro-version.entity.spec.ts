import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { CondicionLogro } from '../enums/condicion-logro.enum';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';
import { LogroVersion, type LogroVersionProps } from './logro-version.entity';

const base: LogroVersionProps = {
  fechaCreacion: new Date(),
  idVersion: 'v',
  idLogro: 'l',
  version: 1,
  nombre: 'Primer tramo',
  descripcion: null,
  condicion: CondicionLogro.FASE_ALCANZADA,
  idCapitulo: null,
  fase: FaseNarrativa.INICIO,
  idVersionRecurso: null,
  creadoPor: 'u',
};
const con = (cambios: Partial<LogroVersionProps>) => () =>
  new LogroVersion({ ...base, ...cambios });

describe('LogroVersion (RF-115)', () => {
  it('solo admite el destino de su condición', () => {
    expect(codigoDe(con({}))).toBeUndefined();
    expect(codigoDe(con({ idCapitulo: 'c' }))).toBe('CONDICION_INCOHERENTE');
    expect(
      codigoDe(con({ condicion: CondicionLogro.PROGRAMA_FINALIZADO })),
    ).toBe('CONDICION_INCOHERENTE');
    expect(codigoDe(con({ condicion: null }))).toBe('CONDICION_INCOHERENTE');
  });
  it('exige nombre', () => {
    expect(codigoDe(con({ nombre: ' ' }))).toBe('TEXTO_VACIO');
  });
});
