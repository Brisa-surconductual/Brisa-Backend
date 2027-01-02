import { EtapaBrisa as Etapa } from '../enums/etapa-brisa.enum';
import { ExpresionBrisa } from '../enums/expresion-brisa.enum';
import {
  validarPublicacion,
  validarSecuencia,
  validarTexto,
  type PosicionSemana,
  type Semana,
} from './contenido-capitulo.policy';

const semana: Semana = {
  unidad: 'unidad',
  titulo: 'Al otro lado del puente',
  textoHistoria: 'La luz cruzó el río.\nEl viento movió las hojas.',
  mensajeTerapeutico: 'Puedes ir a tu ritmo.',
  etapa: Etapa.BROTE,
  expresion: ExpresionBrisa.TRANQUILA,
  escenario: 'bosque',
  accesorios: [],
};
const actual: PosicionSemana = {
  id: 'actual',
  fase: 2,
  orden: 3,
  unidad: 4,
  etapa: Etapa.BROTE,
  vivida: false,
};

describe('RF-114 · contenido de una semana', () => {
  it('admite párrafos y accesorios vacíos', () => {
    expect(() => validarPublicacion(semana)).not.toThrow();
  });

  it.each([
    'titulo',
    'textoHistoria',
    'mensajeTerapeutico',
    'etapa',
    'expresion',
    'escenario',
  ])('exige %s al publicar', (campo) => {
    expect(() => validarPublicacion({ ...semana, [campo]: null })).toThrow(
      'incompleto',
    );
  });

  it('prioriza la asociación de la unidad sobre la falta de texto', () => {
    expect(() =>
      validarPublicacion({ ...semana, unidad: null, titulo: null }),
    ).toThrow('asociado a una unidad');
  });

  it.each([
    'Por tu culpa',
    'Debes hacerlo ahora',
    'Es mejor que tú',
    'nicotina',
    'Usted puede',
    '<script>',
  ])(
    'rechaza lenguaje no permitido en la historia y el mensaje (%s)',
    (texto) => {
      expect(() => validarTexto({ ...semana, textoHistoria: texto })).toThrow();
      expect(() =>
        validarTexto({ ...semana, mensajeTerapeutico: texto }),
      ).toThrow();
    },
  );

  it('mantiene el orden de unidades incluso sin etapa definida', () => {
    expect(() =>
      validarSecuencia({ ...actual, etapa: null }, [
        { ...actual, id: 'siguiente', orden: 4, unidad: 2 },
      ]),
    ).toThrow('orden de los capítulos');
  });

  it('acepta etapas iguales y evita adelantar la semana siguiente', () => {
    const siguiente = {
      ...actual,
      id: 'siguiente',
      fase: 3,
      orden: 1,
      unidad: 6,
    };
    expect(() => validarSecuencia(actual, [siguiente])).not.toThrow();
    expect(() =>
      validarSecuencia({ ...actual, etapa: Etapa.FLORACION }, [siguiente]),
    ).toThrow('retroceder');
  });

  it('permite corregir una etapa no vivida y preserva una ya vivida', () => {
    const anterior = { ...actual, etapa: Etapa.PLANTA_JOVEN };
    expect(() => validarSecuencia(actual, [anterior])).not.toThrow();
    expect(() =>
      validarSecuencia(actual, [{ ...anterior, vivida: true }]),
    ).toThrow('retroceder');
  });
});
