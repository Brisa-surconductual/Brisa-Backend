import { PrismaService } from '../../../../prisma/prisma.service';
import { GestionarParametrosNotificacionUseCase } from '../application/use-cases/gestionar-parametros-notificacion.use-case';
import { TIPOS_PARAMETRO } from '../domain/parametros.types';
import { PARAMETROS_POR_DEFECTO } from '../domain/policies/parametros.policy';
import { PrismaParametrosNotificacionRepository } from './prisma-parametros-notificacion.repository';

/*
 * Integración contra un PostgreSQL local desechable con las migraciones
 * aplicadas, conectando como brisa_app. Nunca apuntar a una base compartida.
 */
const URL_PRUEBA = process.env.BANCO_TEST_DATABASE_URL;
const ACTOR = 'e37c76d5-933c-4da6-9efe-be72a425fea9';

(URL_PRUEBA ? describe : describe.skip)(
  'PrismaParametrosNotificacionRepository',
  () => {
    let prisma: PrismaService;
    let parametros: GestionarParametrosNotificacionUseCase;

    beforeAll(async () => {
      process.env.DATABASE_URL = URL_PRUEBA;
      prisma = new PrismaService();
      await prisma.$connect();
      parametros = new GestionarParametrosNotificacionUseCase(
        new PrismaParametrosNotificacionRepository(prisma),
      );
    });

    afterAll(async () => {
      // Deja los valores iniciales: la suite se puede repetir.
      const vigentes = await parametros.obtener();
      for (const tipo of TIPOS_PARAMETRO)
        await parametros.actualizar(
          ACTOR,
          tipo,
          PARAMETROS_POR_DEFECTO[tipo],
          vigentes[tipo],
        );
      await prisma.$disconnect();
    });

    it('la migración siembra los valores iniciales', async () => {
      await expect(parametros.obtener()).resolves.toEqual(
        PARAMETROS_POR_DEFECTO,
      );
    });

    it('guarda las franjas y las conserva', async () => {
      const nuevas = PARAMETROS_POR_DEFECTO.FRANJAS_HORARIAS.map((f) =>
        f.segmento === 'NOCHE' ? { ...f, hora_fin: '20:30' } : f,
      );

      await parametros.actualizar(
        ACTOR,
        'FRANJAS_HORARIAS',
        nuevas,
        PARAMETROS_POR_DEFECTO.FRANJAS_HORARIAS,
      );

      expect((await parametros.obtener()).FRANJAS_HORARIAS).toEqual(nuevas);
    });

    it('con dos guardados simultáneos solo gana uno', async () => {
      const cambiar = (horas: number) =>
        parametros.actualizar(
          ACTOR,
          'INTERVALO_MINIMO',
          { horas },
          { horas: 3 },
        );

      const resultados = await Promise.allSettled([cambiar(4), cambiar(6)]);

      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(
        1,
      );
      expect(resultados.find((r) => r.status === 'rejected')).toMatchObject({
        reason: { codigo: 'CONFIGURACION_MODIFICADA' },
      });
    });
  },
);
