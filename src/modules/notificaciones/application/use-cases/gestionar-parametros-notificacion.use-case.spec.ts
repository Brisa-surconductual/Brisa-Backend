import { PARAMETROS_POR_DEFECTO } from '../../domain/policies/parametros.policy';
import { ParametrosNotificacionEnMemoria } from '../../infrastructure/parametros-notificacion.en-memoria';
import { GestionarParametrosNotificacionUseCase } from './gestionar-parametros-notificacion.use-case';

const ACTOR = 'e37c76d5-933c-4da6-9efe-be72a425fea9';

const crear = () =>
  new GestionarParametrosNotificacionUseCase(
    new ParametrosNotificacionEnMemoria(),
  );

describe('GestionarParametrosNotificacionUseCase', () => {
  it('entrega los valores iniciales', async () => {
    await expect(crear().obtener()).resolves.toEqual(PARAMETROS_POR_DEFECTO);
  });

  it('guarda el cambio y devuelve el anterior y el vigente', async () => {
    const parametros = crear();

    const resultado = await parametros.actualizar(
      ACTOR,
      'INTERVALO_MINIMO',
      { horas: 5 },
      { horas: 3 },
    );

    expect(resultado).toMatchObject({
      anterior: { horas: 3 },
      vigente: { horas: 5 },
    });
    expect(resultado.actualizadoEn).toBeInstanceOf(Date);
    expect((await parametros.obtener()).INTERVALO_MINIMO).toEqual({ horas: 5 });
  });

  it('de dos cambios sobre el mismo valor solo gana uno', async () => {
    const parametros = crear();
    const cambiar = (horas: number) =>
      parametros.actualizar(ACTOR, 'INTERVALO_MINIMO', { horas }, { horas: 3 });

    const resultados = await Promise.allSettled([cambiar(4), cambiar(6)]);

    expect(resultados.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(resultados[1]).toMatchObject({
      reason: { codigo: 'CONFIGURACION_MODIFICADA', tipo: 'CONFLICTO' },
    });
    expect((await parametros.obtener()).INTERVALO_MINIMO).toEqual({ horas: 4 });
  });

  it('un rechazo deja la configuración anterior intacta', async () => {
    const parametros = crear();

    await expect(
      parametros.actualizar(
        ACTOR,
        'LIMITE_DIARIO',
        { dias_habiles: 9, fines_semana: 3 },
        { fines_semana: 3, dias_habiles: 2 },
      ),
    ).rejects.toMatchObject({ codigo: 'VALOR_PARAMETRO_INVALIDO' });
    await expect(parametros.obtener()).resolves.toEqual(PARAMETROS_POR_DEFECTO);
  });
});
