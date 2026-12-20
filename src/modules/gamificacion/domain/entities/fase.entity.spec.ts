import { codigoDe } from './entidades-gamificacion.spec-helpers';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';
import { Fase } from './fase.entity';

describe('Fase (RF-105)', () => {
  it('acepta el orden fijo de cada fase', () => {
    expect(
      codigoDe(() => new Fase({ codigo: FaseNarrativa.CIERRE, orden: 3 })),
    ).toBeUndefined();
  });
  it('rechaza un orden que no corresponde', () => {
    expect(
      codigoDe(() => new Fase({ codigo: FaseNarrativa.CIERRE, orden: 1 })),
    ).toBe('ORDEN_FASE_INVALIDO');
  });
});
