import { BancoMensajesEnMemoria } from '../../infrastructure/banco-mensajes.en-memoria';
import { GestionarBancoMensajesUseCase } from './gestionar-banco-mensajes.use-case';

const ACTOR = 'e37c76d5-933c-4da6-9efe-be72a425fea9';
const NADA = 'dd8f3987-28b1-4e21-afaf-7dbfcacf4e03';

function crearBanco(terminos: string[] | null = ['vapeo']) {
  const repositorio = new BancoMensajesEnMemoria(terminos);
  return new GestionarBancoMensajesUseCase(repositorio);
}

const nuevo = (contenido = 'Un paso a la vez.', momentos?: string[]) => ({
  tipo: 'MOTIVACIONAL' as const,
  contenido,
  momentos,
});

describe('GestionarBancoMensajesUseCase', () => {
  it('crea en INACTIVO, incluso con un término restringido', async () => {
    const mensaje = await crearBanco().crear(ACTOR, nuevo('Deja el vapeo'));

    expect(mensaje).toMatchObject({
      estado: 'INACTIVO',
      momentos: [],
      validadoEn: null,
    });
  });

  it.each([
    ['sin momentos', ['vapeo'], nuevo(), 'MENSAJE_ACTIVO_SIN_MOMENTO'],
    [
      'sin lista de términos',
      null,
      nuevo('Hola', ['NOCHE']),
      'LISTA_TERMINOS_NO_CONFIGURADA',
    ],
    [
      'con un término restringido',
      ['vapeo'],
      nuevo('Deja el vapeo', ['NOCHE']),
      'TERMINOS_RESTRINGIDOS',
    ],
  ])('no activa %s', async (_, terminos, entrada, codigo) => {
    const banco = crearBanco(terminos);
    const { idMensaje } = await banco.crear(ACTOR, entrada);

    await expect(banco.activar(ACTOR, idMensaje)).rejects.toMatchObject({
      codigo,
    });
    const { items } = await banco.listar({ offset: 0, limit: 20 });
    expect(items[0].estado).toBe('INACTIVO');
  });

  it('informa los términos detectados', async () => {
    const banco = crearBanco();
    const { idMensaje } = await banco.crear(
      ACTOR,
      nuevo('Deja el vapeo', ['NOCHE']),
    );

    await expect(banco.activar(ACTOR, idMensaje)).rejects.toMatchObject({
      terminosDetectados: ['vapeo'],
    });
  });

  it('activa e inactiva, y repetirlo no falla', async () => {
    const banco = crearBanco();
    const { idMensaje } = await banco.crear(ACTOR, nuevo('Hola', ['NOCHE']));

    await banco.activar(ACTOR, idMensaje);
    const activo = await banco.activar(ACTOR, idMensaje);
    expect(activo.estado).toBe('ACTIVO');
    expect(activo.validadoEn).toBeInstanceOf(Date);

    await banco.inactivar(ACTOR, idMensaje);
    await expect(banco.inactivar(ACTOR, idMensaje)).resolves.toMatchObject({
      estado: 'INACTIVO',
    });
  });

  it.each([
    [{ contenido: 'Deja el vapeo' }, 'TERMINOS_RESTRINGIDOS'],
    [{ momentos: [] }, 'MENSAJE_ACTIVO_SIN_MOMENTO'],
  ])(
    'editar un activo con %j se rechaza y lo deja igual',
    async (cambio, codigo) => {
      const banco = crearBanco();
      const { idMensaje } = await banco.crear(ACTOR, nuevo('Hola', ['NOCHE']));
      await banco.activar(ACTOR, idMensaje);

      await expect(
        banco.editar(ACTOR, idMensaje, cambio),
      ).rejects.toMatchObject({ codigo });
      const { items } = await banco.listar({ offset: 0, limit: 20 });
      expect(items[0]).toMatchObject({
        contenido: 'Hola',
        momentos: ['NOCHE'],
        estado: 'ACTIVO',
      });
    },
  );

  it('la lista nueva no inactiva, informa los afectados y bloquea ediciones', async () => {
    const banco = crearBanco();
    const afectado = await banco.crear(ACTOR, nuevo('Un paso', ['NOCHE']));
    const sano = await banco.crear(ACTOR, nuevo('Respira', ['NOCHE']));
    await banco.activar(ACTOR, afectado.idMensaje);
    await banco.activar(ACTOR, sano.idMensaje);
    await banco.crear(ACTOR, nuevo('Otro paso'));

    const resultado = await banco.actualizarTerminos(ACTOR, ['vapeo', 'paso']);

    expect(resultado.terminos).toEqual(['vapeo', 'paso']);
    expect(resultado.afectados).toEqual([
      {
        idMensaje: afectado.idMensaje,
        contenido: 'Un paso',
        terminos: ['paso'],
        tipo: 'MOTIVACIONAL',
        momentos: ['NOCHE'],
      },
    ]);
    const { items } = await banco.listar({
      estado: 'ACTIVO',
      offset: 0,
      limit: 20,
    });
    expect(items).toHaveLength(2);
    await expect(
      banco.editar(ACTOR, afectado.idMensaje, { momentos: ['MANANA'] }),
    ).rejects.toMatchObject({ codigo: 'TERMINOS_RESTRINGIDOS' });
  });

  it('avisa cuando no existe el mensaje o la lista', async () => {
    const banco = crearBanco(null);
    const codigo = { codigo: 'MENSAJE_NO_ENCONTRADO' };

    await expect(banco.activar(ACTOR, NADA)).rejects.toMatchObject(codigo);
    await expect(banco.inactivar(ACTOR, NADA)).rejects.toMatchObject(codigo);
    await expect(
      banco.editar(ACTOR, NADA, { contenido: 'x' }),
    ).rejects.toMatchObject(codigo);
    await expect(banco.obtenerTerminos()).rejects.toMatchObject({
      codigo: 'LISTA_TERMINOS_NO_CONFIGURADA',
    });
  });
});
