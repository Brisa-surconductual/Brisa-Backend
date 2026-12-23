import { Logger } from '@nestjs/common';
import { ReglaGamificacionException } from '../../domain/exceptions/regla-gamificacion.exception';
import { GamificacionNoDisponibleException } from '../../domain/repositories/gamificacion-no-disponible.exception';
import { PrismaDelEstudianteRepository } from './prisma-del-estudiante.repository';

const idUsuario = '1a7da199-454a-4626-8dff-0a29d0db76c8';

class RepositorioDePrueba extends PrismaDelEstudianteRepository {
  ejecutar<T>(
    id: string,
    operacion: (filtro: { id_usuario: string }) => Promise<T>,
  ): Promise<T> {
    return this.delEstudiante(id, operacion);
  }
}

describe('PrismaDelEstudianteRepository (RF-118)', () => {
  const repositorio = new RepositorioDePrueba();
  let log: jest.SpyInstance;

  beforeEach(() => {
    log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => log.mockRestore());

  it('entrega a la consulta el filtro del estudiante', async () => {
    await expect(
      repositorio.ejecutar(idUsuario, (filtro) => Promise.resolve(filtro)),
    ).resolves.toEqual({ id_usuario: idUsuario });
  });

  // En Prisma, { id_usuario: undefined } no filtra: devolvería datos de todos.
  it.each([undefined, null, '', 'otro', ['a']])(
    'no ejecuta la consulta sin un id_usuario válido (%p)',
    async (valor) => {
      const operacion = jest.fn();

      await expect(
        repositorio.ejecutar(valor as unknown as string, operacion),
      ).rejects.toThrow('id_usuario');
      expect(operacion).not.toHaveBeenCalled();
    },
  );

  it('traduce un fallo técnico a gamificación no disponible, con su causa', async () => {
    const causa = new Error('conexión perdida');

    const error = await repositorio
      .ejecutar(idUsuario, () => Promise.reject(causa))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GamificacionNoDisponibleException);
    expect(error).toMatchObject({ tipo: 'NO_DISPONIBLE', cause: causa });
  });

  it('deja en el log la causa del 503, sin el mensaje del error', async () => {
    const causa = Object.assign(new Error('dato del estudiante'), {
      code: 'P2022',
    });

    await expect(
      repositorio.ejecutar(idUsuario, () => Promise.reject(causa)),
    ).rejects.toThrow(GamificacionNoDisponibleException);
    expect(log).toHaveBeenCalledWith(
      'Fallo de persistencia en M-06: Error P2022.',
    );
  });

  it('no oculta una regla de negocio como indisponibilidad', async () => {
    const regla = new ReglaGamificacionException('REGLA', 'Regla incumplida.');

    await expect(
      repositorio.ejecutar(idUsuario, () => Promise.reject(regla)),
    ).rejects.toBe(regla);
  });
});
