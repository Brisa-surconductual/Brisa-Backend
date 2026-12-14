import { GestionarParametrosNotificacionUseCase } from '../../../notificaciones/application/use-cases/gestionar-parametros-notificacion.use-case';
import { PARAMETROS_POR_DEFECTO } from '../../../notificaciones/domain/policies/parametros.policy';
import { ParametrosNotificacionEnMemoria } from '../../../notificaciones/infrastructure/parametros-notificacion.en-memoria';
import { ActualizarParametroNotificacionUseCase } from '../../application/use-cases/configuracion/actualizar-parametro-notificacion.use-case';
import type { AuditoriaService } from '../../application/services/auditoria.service';
import { M07ParametrosNotificacionAdapter } from './m07-parametros-notificacion.adapter';

const ACTOR = 'e37c76d5-933c-4da6-9efe-be72a425fea9';

const conectar = () =>
  new M07ParametrosNotificacionAdapter(
    new GestionarParametrosNotificacionUseCase(
      new ParametrosNotificacionEnMemoria(),
    ),
  );

describe('M07ParametrosNotificacionAdapter', () => {
  it('entrega y guarda con la forma del contrato de RF-137', async () => {
    const adaptador = conectar();

    await expect(adaptador.obtenerParametros()).resolves.toEqual(
      PARAMETROS_POR_DEFECTO,
    );
    const cambio = await adaptador.actualizarParametro(
      'LIMITE_DIARIO',
      { dias_habiles: 1, fines_semana: 2 },
      { dias_habiles: 2, fines_semana: 3 },
      { id_usuario_administrativo: ACTOR },
    );

    expect(cambio).toEqual({
      valor_anterior: { dias_habiles: 2, fines_semana: 3 },
      valor_vigente: { dias_habiles: 1, fines_semana: 2 },
      fecha_actualizacion: expect.any(String) as string,
    });
  });

  it('M08 reenvía el rechazo de M07 con su texto y no audita', async () => {
    const registrarDiferido = jest.fn();
    const casoDeUso = new ActualizarParametroNotificacionUseCase(conectar(), {
      registrarDiferido,
    } as unknown as AuditoriaService);

    await expect(
      casoDeUso.execute({ idUsuario: ACTOR } as never, 'INTERVALO_MINIMO', {
        valor_nuevo: { horas: 2 },
        valor_anterior_esperado: { horas: 3 },
      }),
    ).rejects.toMatchObject({
      codigo: 'VALOR_PARAMETRO_INVALIDO',
      mensajePersonalizado:
        'El valor ingresado no es válido para este parámetro. Verifique el rango permitido.',
    });
    expect(registrarDiferido).not.toHaveBeenCalled();
  });

  it('traduce el conflicto de M07 a un rechazo 409', async () => {
    await expect(
      conectar().actualizarParametro(
        'INTERVALO_MINIMO',
        { horas: 4 },
        { horas: 8 },
        { id_usuario_administrativo: ACTOR },
      ),
    ).rejects.toMatchObject({
      name: 'RechazoConfiguracionError',
      tipo: 'CONFLICTO',
      codigo: 'CONFIGURACION_MODIFICADA',
    });
  });
});
