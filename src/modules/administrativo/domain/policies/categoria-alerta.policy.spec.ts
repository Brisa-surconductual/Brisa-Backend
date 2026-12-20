import { categoriaAlerta } from './categoria-alerta.policy';

describe('categoriaAlerta (RF-142)', () => {
  it.each([null, undefined, 'ACTIVA', 'PENDIENTE', 'EN_REVISION'] as const)(
    'sin atender y vigente (%s) es ACTIVA',
    (estado) => expect(categoriaAlerta(estado, false)).toBe('ACTIVA'),
  );

  it.each([null, 'ACTIVA', 'RESUELTA', 'DESCARTADA'] as const)(
    'atendida en M-8 es ATENDIDA aunque M05 informe %s',
    (estado) => expect(categoriaAlerta(estado, true)).toBe('ATENDIDA'),
  );

  it('sin atender y resuelta es RESUELTA', () => {
    expect(categoriaAlerta('RESUELTA', false)).toBe('RESUELTA');
  });

  it.each(['DESCARTADA', 'ATENDIDA'] as const)(
    '%s en M05 sin atención en M-8 no se cuenta',
    (estado) => expect(categoriaAlerta(estado, false)).toBeNull(),
  );
});
