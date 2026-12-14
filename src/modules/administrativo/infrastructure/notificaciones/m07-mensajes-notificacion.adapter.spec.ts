import { GestionarBancoMensajesUseCase } from '../../../notificaciones/application/use-cases/gestionar-banco-mensajes.use-case';
import { BancoMensajesError } from '../../../notificaciones/domain/mensajes.types';
import { M07MensajesNotificacionAdapter } from './m07-mensajes-notificacion.adapter';

const ID = 'dd8f3987-28b1-4e21-afaf-7dbfcacf4e03';

function conFallo(error: Error) {
  const fallar = () => Promise.reject(error);
  return new M07MensajesNotificacionAdapter({
    crear: fallar,
    activar: fallar,
    listar: fallar,
    actualizarTerminos: fallar,
  } as unknown as GestionarBancoMensajesUseCase);
}

describe('M07MensajesNotificacionAdapter', () => {
  const entrada = {
    tipo_mensaje: 'MOTIVACIONAL' as const,
    contenido_mensaje: 'Hola',
  };

  it('traduce los errores de M07 conservando los términos detectados', async () => {
    const adaptador = conFallo(
      new BancoMensajesError('TERMINOS_RESTRINGIDOS', ['vapeo']),
    );

    await expect(adaptador.activar('actor', ID)).rejects.toMatchObject({
      name: 'GestionContenidoException',
      codigo: 'TERMINOS_RESTRINGIDOS',
      detalles: ['vapeo'],
    });
  });

  it('convierte un fallo de guardado en el error de RF-84 o RF-85', async () => {
    const adaptador = conFallo(new Error('sin conexión'));

    await expect(adaptador.crear('actor', entrada)).rejects.toMatchObject({
      codigo: 'ERROR_GUARDAR_MENSAJE',
      tipo: 'FALLO_INTERNO',
    });
    await expect(
      adaptador.actualizarTerminos('actor', { terminos: ['a'] }),
    ).rejects.toMatchObject({ codigo: 'ERROR_GUARDAR_TERMINOS' });
    await expect(adaptador.listar({ offset: 0, limit: 20 })).rejects.toThrow(
      'sin conexión',
    );
  });
});
