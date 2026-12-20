import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { CanalTexto } from '../enums/canal-texto.enum';
import { ResultadoValidacionLenguaje } from '../enums/resultado-validacion-lenguaje.enum';
import { EstadoRecursoBrisa } from '../enums/estado-recurso-brisa.enum';
import { SituacionVoz } from '../enums/situacion-voz.enum';
import { TonoVoz } from '../enums/tono-voz.enum';
import { TextoBrisa, type TextoBrisaProps } from './texto-brisa.entity';

const base: TextoBrisaProps = {
  fechaCreacion: new Date(),
  idTexto: 't',
  idSerie: 's',
  version: 1,
  situacion: SituacionVoz.BIENVENIDA,
  tono: TonoVoz.CALIDO,
  canal: CanalTexto.APP,
  texto: 'Hola',
  estado: EstadoRecursoBrisa.BORRADOR,
  resultadoValidacion: null,
  creadoPor: 'u',
};

describe('TextoBrisa (RF-167)', () => {
  it('solo publica un texto aprobado', () => {
    const publicado = { ...base, estado: EstadoRecursoBrisa.PUBLICADO };
    expect(codigoDe(() => new TextoBrisa(publicado))).toBe('TEXTO_SIN_APROBAR');
    expect(
      codigoDe(
        () =>
          new TextoBrisa({
            ...publicado,
            resultadoValidacion: ResultadoValidacionLenguaje.APROBADO,
          }),
      ),
    ).toBeUndefined();
  });
  it('exige texto y versión', () => {
    expect(codigoDe(() => new TextoBrisa(base))).toBeUndefined();
    expect(codigoDe(() => new TextoBrisa({ ...base, texto: '' }))).toBe(
      'TEXTO_VACIO',
    );
    expect(codigoDe(() => new TextoBrisa({ ...base, version: -1 }))).toBe(
      'VERSION_INVALIDA',
    );
  });
});
