import { rechazoHttp } from '../../../../../../test/support/excepciones-http';
import { SIN_FLUJOS } from '../../../domain/repositories/activacion-cronograma.repository';
import { UnidadTemporal } from '../../../domain/entities/unidad-temporal.entity';
import { EstadoCronograma } from '../../../domain/enums/estado-cronograma.enum';
import { UnidadesTemporalesNoContinuasException } from '../../../domain/exeption/unidades-temporales/unidades-temporales-no-continuas.exception';
import { CronogramaRepository } from '../../../domain/repositories/cronograma.repository';
import { ContenidoCronogramaRepository } from '../../../domain/repositories/contenido-cronograma.repository';
import { UnidadTemporalRepository } from '../../../domain/repositories/unidad-temporal.repository';
import { ReordenarUnidadTemporalService } from '../../service/reordenar-unidad-temporal.service';
import { ValidarSolapamientoTemporalService } from '../../service/validar-solapamiento-temporal.service';
import { ActualizarUnidadTemporalUseCase } from './actualizar-unidad-temporal.use-case';
import { EliminarUnidadTemporalUseCase } from './eliminar-unidad-temporal.use-case';

// Fechas futuras: las unidades aún no empiezan, así que se pueden editar.
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const unidad = (
  id: string,
  nombre: string,
  inicio: string,
  fin: string,
  orden: number,
) =>
  new UnidadTemporal(
    id,
    'crono',
    nombre,
    orden,
    dia(inicio),
    dia(fin),
    false,
    dia('2026-01-01'),
    dia('2026-01-01'),
  );

const UNIDADES = [
  unidad('u1', 'Semana 1', '2030-01-07', '2030-01-13', 1),
  unidad('u2', 'Semana 2', '2030-01-14', '2030-01-20', 2),
  unidad('u3', 'Semana 3', '2030-01-21', '2030-01-27', 3),
];

const consultarFlujos = jest.fn();
const flujosDeUnidad = {
  consultar: consultarFlujos,
  usaContenido: jest.fn(),
};
beforeEach(() => consultarFlujos.mockResolvedValue(SIN_FLUJOS));

function repositorios(estado: EstadoCronograma) {
  const unidades = {
    obtenerPorIdUnidadTemporal: jest.fn((id: string) =>
      Promise.resolve(
        UNIDADES.find((u) => u.id_unidad_Temporal === id) ?? null,
      ),
    ),
    obtenerPorCronograma: jest.fn().mockResolvedValue(UNIDADES),
    actualizarConReordenamiento: jest.fn().mockResolvedValue(undefined),
    eliminarConReordenamiento: jest.fn().mockResolvedValue(undefined),
  };
  const cronogramas = {
    buscarPorId: jest.fn().mockResolvedValue({
      estado,
      fecha_activacion: dia('2030-01-07'),
    }),
  };
  return { unidades, cronogramas };
}

function actualizar(estado: EstadoCronograma) {
  const { unidades, cronogramas } = repositorios(estado);
  const useCase = new ActualizarUnidadTemporalUseCase(
    unidades as unknown as UnidadTemporalRepository,
    new ValidarSolapamientoTemporalService(),
    new ReordenarUnidadTemporalService(),
    cronogramas as unknown as CronogramaRepository,
    flujosDeUnidad,
  );
  return { useCase, unidades };
}

function eliminar(estado: EstadoCronograma) {
  const { unidades, cronogramas } = repositorios(estado);
  const contenidos = {
    existeContenidoParaUnidadTemporal: jest.fn().mockResolvedValue(false),
  };
  const useCase = new EliminarUnidadTemporalUseCase(
    unidades as unknown as UnidadTemporalRepository,
    new ReordenarUnidadTemporalService(),
    contenidos as unknown as ContenidoCronogramaRepository,
    cronogramas as unknown as CronogramaRepository,
    flujosDeUnidad,
  );
  return { useCase, unidades };
}

describe('Unidades continuas en un cronograma activo', () => {
  it('rechaza acortar una unidad si deja días libres antes de la siguiente', async () => {
    const { useCase, unidades } = actualizar(EstadoCronograma.ACTIVO);

    await expect(
      useCase.execute({
        idUnidadTemporal: 'u1',
        fecha_fin: dia('2030-01-10'),
      }),
    ).rejects.toThrow(
      'Entre «Semana 1» (termina el 2030-01-10) y «Semana 2» (empieza el 2030-01-14) quedan 3 días sin unidad.',
    );
    expect(unidades.actualizarConReordenamiento).not.toHaveBeenCalled();
  });

  it('permite cambiar el nombre sin tocar las fechas', async () => {
    const { useCase, unidades } = actualizar(EstadoCronograma.ACTIVO);

    await useCase.execute({
      idUnidadTemporal: 'u2',
      nombre: 'Semana dos',
    });

    expect(unidades.actualizarConReordenamiento).toHaveBeenCalled();
  });

  it('en un borrador (inactivo) permite dejar días libres mientras se arma', async () => {
    const { useCase, unidades } = actualizar(EstadoCronograma.INACTIVO);

    await useCase.execute({
      idUnidadTemporal: 'u1',
      fecha_fin: dia('2030-01-10'),
    });

    expect(unidades.actualizarConReordenamiento).toHaveBeenCalled();
  });

  it('rechaza borrar una unidad intermedia', async () => {
    const { useCase, unidades } = eliminar(EstadoCronograma.ACTIVO);

    await expect(
      useCase.execute({ idUnidadTemporal: 'u2' }),
    ).rejects.toBeInstanceOf(UnidadesTemporalesNoContinuasException);
    expect(unidades.eliminarConReordenamiento).not.toHaveBeenCalled();
  });

  it('permite borrar la última unidad: no deja días libres entre las demás', async () => {
    const { useCase, unidades } = eliminar(EstadoCronograma.ACTIVO);

    await useCase.execute({ idUnidadTemporal: 'u3' });

    expect(unidades.eliminarConReordenamiento).toHaveBeenCalled();
  });
});

describe('Editar una unidad y la fecha de activación', () => {
  it('no la mueve antes de la activación del cronograma', async () => {
    const { useCase, unidades } = actualizar(EstadoCronograma.INACTIVO);

    await expect(
      rechazoHttp(
        useCase.execute({
          idUnidadTemporal: 'u1',
          fecha_inicio: dia('2030-01-05'),
        }),
      ),
    ).rejects.toMatchObject({
      status: 422,
      response: { codigo: 'UNIDAD_ANTES_DE_ACTIVACION' },
    });
    expect(unidades.actualizarConReordenamiento).not.toHaveBeenCalled();
  });
});

describe('Unidad con conversación del chat', () => {
  it('no se acorta dejando nodos fuera, pero sí hasta el último día usado', async () => {
    consultarFlujos.mockResolvedValue({ ...SIN_FLUJOS, ultimoDia: 5 });
    const { useCase, unidades } = actualizar(EstadoCronograma.INACTIVO);

    await expect(
      rechazoHttp(
        useCase.execute({
          idUnidadTemporal: 'u3',
          fecha_fin: dia('2030-01-24'),
        }),
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: { codigo: 'UNIDAD_CON_NODOS_FUERA_DE_RANGO' },
    });
    await useCase.execute({
      idUnidadTemporal: 'u3',
      fecha_fin: dia('2030-01-25'),
    });
    expect(unidades.actualizarConReordenamiento).toHaveBeenCalledTimes(1);
  });

  it('no se elimina si la conversación está publicada', async () => {
    consultarFlujos.mockResolvedValue({ ...SIN_FLUJOS, publicado: true });
    const { useCase, unidades } = eliminar(EstadoCronograma.INACTIVO);

    await expect(
      rechazoHttp(useCase.execute({ idUnidadTemporal: 'u3' })),
    ).rejects.toMatchObject({
      status: 409,
      response: { codigo: 'UNIDAD_CON_FLUJO_PUBLICADO' },
    });
    expect(unidades.eliminarConReordenamiento).not.toHaveBeenCalled();
  });
});
