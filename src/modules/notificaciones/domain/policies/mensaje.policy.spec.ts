import { prepararContenido, prepararMomentos } from './mensaje.policy';

describe('prepararContenido (RF-84)', () => {
  it('recorta y cuenta caracteres visibles', () => {
    expect(prepararContenido(` ${'🙂'.repeat(160)} `)).toBe('🙂'.repeat(160));
    expect(() => prepararContenido('a'.repeat(161))).toThrow(
      'CONTENIDO_NO_PERMITIDO',
    );
  });

  it('exige contenido', () => {
    expect(() => prepararContenido('   ')).toThrow('MENSAJE_INCOMPLETO');
  });

  it.each(['Hola {nombre}', 'x }'])('rechaza marcadores: %s', (t) => {
    expect(() => prepararContenido(t)).toThrow('CONTENIDO_NO_PERMITIDO');
  });
});

describe('prepararMomentos (RF-86)', () => {
  it('ordena, quita repetidos y rechaza desconocidos', () => {
    expect(prepararMomentos(['NOCHE', 'MANANA', 'NOCHE'])).toEqual([
      'MANANA',
      'NOCHE',
    ]);
    expect(prepararMomentos([])).toEqual([]);
    expect(() => prepararMomentos(['MADRUGADA'])).toThrow('MOMENTO_INVALIDO');
  });
});
