import { construirNotificacion } from './notificacion.policy';

describe('construirNotificacion (RF-170)', () => {
  it('arma el JSON del push firmado por Brisa', () => {
    expect(
      construirNotificacion('n1', { cuerpo: 'Hola', destino: 'DIARIO' }),
    ).toEqual({
      id_notificacion: 'n1',
      titulo: 'Brisa',
      cuerpo: 'Hola',
      destino: 'DIARIO',
    });
  });

  it('ignora cualquier otro dato, incluido un título ya encolado', () => {
    const encolado = { titulo: 'Otro', cuerpo: 'Hola', extra: 'x' };
    expect(construirNotificacion('n1', encolado)).toEqual({
      id_notificacion: 'n1',
      titulo: 'Brisa',
      cuerpo: 'Hola',
    });
  });
});
