import { RecursoNarrativoAjenoException } from '../../application/exceptions/recurso-narrativo-ajeno.exception';
import { ReglaGamificacionException } from '../../domain/exceptions/regla-gamificacion.exception';
import { GamificacionNoDisponibleException } from '../../domain/repositories/gamificacion-no-disponible.exception';
import { serializarExcepcionGamificacion } from './contrato-excepciones';

describe('serializarExcepcionGamificacion (contrato HU-01 de M-06)', () => {
  it('responde 403 con el cuerpo del contrato', () => {
    expect(
      serializarExcepcionGamificacion(new RecursoNarrativoAjenoException()),
    ).toEqual({
      statusCode: 403,
      message:
        'Acceso denegado. El recurso narrativo no pertenece al usuario autenticado.',
    });
  });

  it('responde 503 con el cuerpo del contrato', () => {
    expect(
      serializarExcepcionGamificacion(
        new GamificacionNoDisponibleException({ cause: new Error('x') }),
      ),
    ).toEqual({
      statusCode: 503,
      message:
        'Módulo de gamificación en modo degradado. Se entrega estado provisional. M02 y M03 no afectados.',
    });
  });

  it('no altera las demás excepciones', () => {
    expect(
      serializarExcepcionGamificacion(
        new ReglaGamificacionException('REGLA', 'Regla.'),
      ),
    ).toBeUndefined();
  });
});
