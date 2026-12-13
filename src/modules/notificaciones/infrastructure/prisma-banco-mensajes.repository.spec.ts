import { Client } from 'pg';
import { PrismaService } from '../../../../prisma/prisma.service';
import { GestionarBancoMensajesUseCase } from '../application/use-cases/gestionar-banco-mensajes.use-case';
import { PrismaBancoMensajesRepository } from './prisma-banco-mensajes.repository';

/*
 * Integración contra un PostgreSQL local desechable con las migraciones
 * aplicadas, conectando como brisa_app. Nunca apuntar a una base compartida.
 */
const URL_PRUEBA = process.env.BANCO_TEST_DATABASE_URL;
const ACTOR = 'e37c76d5-933c-4da6-9efe-be72a425fea9';
const SEMILLA = ['vape', 'vapeo', 'nicotina'];

(URL_PRUEBA ? describe : describe.skip)('PrismaBancoMensajesRepository', () => {
  let prisma: PrismaService;
  let repositorio: PrismaBancoMensajesRepository;
  let banco: GestionarBancoMensajesUseCase;

  const nuevo = (contenido: string) => ({
    tipo: 'CELEBRACION_LOGRO' as const,
    contenido,
    momentos: ['NOCHE', 'MANANA'],
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_PRUEBA;
    prisma = new PrismaService();
    await prisma.$connect();
    repositorio = new PrismaBancoMensajesRepository(prisma);
    banco = new GestionarBancoMensajesUseCase(repositorio);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('trae la lista inicial de la migración', async () => {
    const { terminos } = await banco.obtenerTerminos();
    expect(terminos).toEqual(expect.arrayContaining(SEMILLA));
  });

  it('crea, lista con filtro y paginación, edita y activa', async () => {
    const primero = await banco.crear(ACTOR, nuevo('Buen logro'));
    const segundo = await banco.crear(ACTOR, nuevo('Sigue así'));

    const pagina = await banco.listar({
      tipo: 'CELEBRACION_LOGRO',
      estado: 'INACTIVO',
      offset: 0,
      limit: 1,
    });
    expect(pagina.total).toBeGreaterThanOrEqual(2);
    expect(pagina.items).toHaveLength(1);
    expect(pagina.items[0].idMensaje).toBe(segundo.idMensaje);
    expect(pagina.items[0].momentos).toEqual(['MANANA', 'NOCHE']);

    await banco.editar(ACTOR, primero.idMensaje, { contenido: 'Gran logro' });
    const activo = await banco.activar(ACTOR, primero.idMensaje);
    expect(activo).toMatchObject({ estado: 'ACTIVO', contenido: 'Gran logro' });
    expect(activo.validadoEn).toBeInstanceOf(Date);
  });

  it('no cambia nada si la decisión falla o el mensaje no existe', async () => {
    const mensaje = await banco.crear(ACTOR, nuevo('Deja el vapeo'));

    await expect(banco.activar(ACTOR, mensaje.idMensaje)).rejects.toMatchObject(
      { codigo: 'TERMINOS_RESTRINGIDOS' },
    );
    await expect(
      banco.activar(ACTOR, 'dd8f3987-28b1-4e21-afaf-7dbfcacf4e03'),
    ).rejects.toMatchObject({ codigo: 'MENSAJE_NO_ENCONTRADO' });
  });

  it('activar espera a un cambio de lista en curso y usa la lista nueva', async () => {
    const mensaje = await banco.crear(ACTOR, nuevo('Un paso más'));
    const otra = new Client({ connectionString: URL_PRUEBA });
    await otra.connect();
    await otra.query('BEGIN');
    await otra.query(
      'UPDATE notificaciones.configuracion_terminos SET actualizado_en = now()',
    );
    await otra.query(
      "INSERT INTO notificaciones.terminos_restringidos (normalizado, termino, posicion) VALUES ('paso', 'paso', 99)",
    );

    let terminado = false;
    const activacion = banco
      .activar(ACTOR, mensaje.idMensaje)
      .then(
        () => 'ACTIVO',
        (error: { codigo: string }) => error.codigo,
      )
      .finally(() => (terminado = true));
    await new Promise((resolver) => setTimeout(resolver, 500));
    expect(terminado).toBe(false);

    await otra.query('COMMIT');
    await otra.end();
    await expect(activacion).resolves.toBe('TERMINOS_RESTRINGIDOS');
  });

  it('reemplaza la lista y devuelve la anterior y los activos', async () => {
    const mensaje = await banco.crear(ACTOR, nuevo('Respira hondo'));
    await banco.activar(ACTOR, mensaje.idMensaje);

    const resultado = await banco.actualizarTerminos(ACTOR, [
      'vapeo',
      'Respíra',
    ]);

    expect(resultado.afectados.map((a) => a.idMensaje)).toContain(
      mensaje.idMensaje,
    );
    expect((await banco.obtenerTerminos()).terminos).toEqual([
      'vapeo',
      'Respíra',
    ]);
  });
});
