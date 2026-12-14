import { BancoMensajesError } from '../mensajes.types';
import { detectarTerminos, prepararTerminos } from './terminos.policy';

describe('detectarTerminos (RF-85)', () => {
  it.each(['¡Vapéo!', 'VAPEO', 'sin  vapeo.', 'vapeo'])('detecta "%s"', (t) => {
    expect(detectarTerminos(t, ['vapeo'])).toEqual(['vapeo']);
  });

  it.each([
    ['guion discrecional', 'Deja el va\u00ADpeo'],
    ['espacio de ancho cero', 'Deja el vap\u200Beo'],
    ['letras de ancho completo', 'Deja el \uFF56\uFF41\uFF50\uFF45\uFF4F'],
  ])('no se esconde con %s', (_caso, texto) => {
    expect(detectarTerminos(texto, ['vapeo'])).toEqual(['vapeo']);
  });

  it('no coincide dentro de otra palabra', () => {
    expect(detectarTerminos('El vapor del café', ['vape', 'vapo'])).toEqual([]);
  });

  it('conserva la ñ', () => {
    expect(detectarTerminos('Un año más', ['ano'])).toEqual([]);
    expect(detectarTerminos('Un AÑO más', ['año'])).toEqual(['año']);
  });

  it('reconoce frases con espacios de más', () => {
    expect(detectarTerminos('deja el   vaper hoy', ['el vaper'])).toEqual([
      'el vaper',
    ]);
  });

  it('no interpreta el término como expresión regular', () => {
    expect(detectarTerminos('hola', ['h.la', '(x'])).toEqual([]);
  });
});

describe('prepararTerminos', () => {
  it('quita duplicados normalizados y líneas en blanco', () => {
    expect(prepararTerminos(['Vapeo', ' vapéo ', ' '])).toEqual(['Vapeo']);
  });

  it.each([[[' ', '']], [[]], [['a'.repeat(61)]]])(
    'rechaza la lista %j',
    (lista) => {
      expect(() => prepararTerminos(lista)).toThrow(BancoMensajesError);
      expect(() => prepararTerminos(lista)).toThrow('LISTA_TERMINOS_INVALIDA');
    },
  );
});
