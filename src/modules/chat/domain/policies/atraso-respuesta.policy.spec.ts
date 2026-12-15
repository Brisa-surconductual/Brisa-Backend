import { AtrasoRespuesta, clasificarAtraso } from './atraso-respuesta.policy';

// Pregunta del lunes 2 en una unidad que termina el domingo 8 (hora de Colombia).
const finDiaPregunta = new Date('2026-11-03T00:00:00-05:00');
const finUnidad = new Date('2026-11-09T00:00:00-05:00');
const clasificar = (capturada: string) =>
  clasificarAtraso(new Date(capturada), finDiaPregunta, finUnidad);

describe('clasificarAtraso', () => {
  it.each([
    ['2026-11-02T23:59:59-05:00', AtrasoRespuesta.A_TIEMPO],
    ['2026-11-03T00:00:00-05:00', AtrasoRespuesta.ATRASADA_EN_UNIDAD],
    ['2026-11-08T23:59:59-05:00', AtrasoRespuesta.ATRASADA_EN_UNIDAD],
    ['2026-11-09T00:00:00-05:00', AtrasoRespuesta.UNIDAD_TERMINADA],
  ])('respondida en %s es %s', (capturada, esperado) => {
    expect(clasificar(capturada)).toBe(esperado);
  });
});
