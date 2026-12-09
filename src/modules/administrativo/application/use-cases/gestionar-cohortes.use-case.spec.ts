import { comoHttpException } from '../../../../../test/support/excepciones-http';
import type { Prisma } from '@prisma/client';
import {
  CronogramaPort,
  type CronogramaParaAsociar,
} from '../../../cronograma/application/ports/cronograma.port';
import { EstadoCronograma } from '../../../cronograma/domain/enums/estado-cronograma.enum';
import type {
  Cohorte,
  DatosCohorte,
} from '../../domain/entities/cohorte/cohorte.entity';
import { EstadoCohorte } from '../../domain/enums/estado-cohorte.enum';
import { CohortesRepository } from '../../domain/repositories/cohortes.repository';
import { AuditoriaService } from '../services/auditoria.service';
import { GestionarCohortesUseCase } from './gestionar-cohortes.use-case';

const tx = {} as Prisma.TransactionClient;
const ctx = {
  idUsuario: 'admin',
  idSesion: 'sesion',
  direccionIp: '127.0.0.1',
} as Parameters<GestionarCohortesUseCase['crear']>[0];

const datos: DatosCohorte = {
  nombre_cohorte: 'Cohorte',
  fecha_inicio_programa: '2099-01-10',
  fecha_fin_programa: '2099-06-30',
  id_cronograma: 'cronograma-a',
};

const existente: Cohorte = {
  ...datos,
  nombre_cohorte: 'Cohorte 2099-I',
  id_cohorte: 'cohorte-1',
  estado: EstadoCohorte.ACTIVA,
  fecha_actualizacion: '2026-12-01T00:00:00.000Z',
};

const libre: CronogramaParaAsociar = {
  nombre: 'Programa 12 semanas',
  estado: EstadoCronograma.ACTIVO,
  esBase: false,
  inicioPlantilla: null,
  finPlantilla: null,
};

function preparar(
  cronograma: CronogramaParaAsociar | null = libre,
  otraCohorte: Pick<Cohorte, 'id_cohorte' | 'nombre_cohorte'> | null = null,
) {
  const cohortes = {
    buscarOtraCohorteDelCronograma: jest.fn().mockResolvedValue(otraCohorte),
    buscarParaActualizar: jest.fn().mockResolvedValue({ ...existente }),
    crear: jest.fn((_tx, id: string, d: DatosCohorte) =>
      Promise.resolve({ ...existente, ...d, id_cohorte: id }),
    ),
    actualizar: jest.fn((_tx, c: Cohorte) => Promise.resolve(c)),
  };
  const cronogramas = {
    obtenerParaAsociar: jest.fn().mockResolvedValue(cronograma),
  };
  const auditoria = {
    ejecutar: jest.fn(
      (_ctx, _accion, operacion: (t: Prisma.TransactionClient) => unknown) =>
        operacion(tx),
    ),
  };
  const useCase = new GestionarCohortesUseCase(
    cohortes as unknown as CohortesRepository,
    cronogramas as unknown as CronogramaPort,
    auditoria as unknown as AuditoriaService,
  );
  return { useCase, cohortes };
}

type CuerpoError = { codigo: string; mensaje: string; detalles?: unknown };

const rechazo = (promesa: Promise<unknown>) =>
  promesa.then(
    () => {
      throw new Error('Se esperaba un rechazo');
    },
    (error: unknown) => {
      const http = comoHttpException(error);
      return {
        status: http.getStatus(),
        ...(http.getResponse() as CuerpoError),
      };
    },
  );

describe('GestionarCohortesUseCase: un cronograma por cohorte', () => {
  it('crea la cohorte con un cronograma activo, libre y que no es el base', async () => {
    const { useCase, cohortes } = preparar();
    await expect(useCase.crear(ctx, datos)).resolves.toMatchObject(datos);
    expect(cohortes.buscarOtraCohorteDelCronograma).toHaveBeenCalledWith(
      tx,
      'cronograma-a',
      undefined,
    );
  });

  it('CA-B1-1: rechaza crear con un cronograma de otra cohorte y nombra ambos', async () => {
    const { useCase, cohortes } = preparar(libre, {
      id_cohorte: 'cohorte-2',
      nombre_cohorte: 'Cohorte 2098-II',
    });
    await expect(rechazo(useCase.crear(ctx, datos))).resolves.toEqual({
      status: 409,
      statusCode: 409,
      codigo: 'CRONOGRAMA_YA_ASIGNADO_A_COHORTE',
      mensaje:
        'El cronograma «Programa 12 semanas» ya pertenece a la cohorte «Cohorte 2098-II».',
      detalles: {
        id_cronograma: 'cronograma-a',
        nombre_cronograma: 'Programa 12 semanas',
        id_cohorte: 'cohorte-2',
        nombre_cohorte: 'Cohorte 2098-II',
      },
    });
    expect(cohortes.crear).not.toHaveBeenCalled();
  });

  it('CA-B1-1: al editar no se cuenta a sí misma como dueña del cronograma', async () => {
    const { useCase, cohortes } = preparar(libre, {
      id_cohorte: 'cohorte-2',
      nombre_cohorte: 'Cohorte 2098-II',
    });
    await expect(
      rechazo(
        useCase.actualizar(ctx, 'cohorte-1', { id_cronograma: 'cronograma-b' }),
      ),
    ).resolves.toMatchObject({ codigo: 'CRONOGRAMA_YA_ASIGNADO_A_COHORTE' });
    expect(cohortes.buscarOtraCohorteDelCronograma).toHaveBeenCalledWith(
      tx,
      'cronograma-b',
      'cohorte-1',
    );
    expect(cohortes.actualizar).not.toHaveBeenCalled();
  });

  it('rechaza el cronograma base con su nombre', async () => {
    const { useCase } = preparar({
      ...libre,
      nombre: 'Base Brisa',
      esBase: true,
    });
    await expect(rechazo(useCase.crear(ctx, datos))).resolves.toMatchObject({
      status: 422,
      codigo: 'CRONOGRAMA_BASE_NO_ASIGNABLE',
      mensaje: expect.stringContaining('«Base Brisa»') as unknown,
    });
  });

  it('nombra el cronograma inactivo y conserva CRONOGRAMA_NO_ENCONTRADO', async () => {
    await expect(
      rechazo(preparar(null).useCase.crear(ctx, datos)),
    ).resolves.toMatchObject({
      status: 404,
      codigo: 'CRONOGRAMA_NO_ENCONTRADO',
    });
    await expect(
      rechazo(
        preparar({ ...libre, estado: EstadoCronograma.INACTIVO }).useCase.crear(
          ctx,
          datos,
        ),
      ),
    ).resolves.toMatchObject({
      status: 422,
      codigo: 'CRONOGRAMA_NO_ACTIVO',
      mensaje: expect.stringContaining('«Programa 12 semanas»') as unknown,
    });
  });

  describe('duración del programa según la plantilla', () => {
    // Plantilla de 2026-01-05 a 2026-03-30: 84 días.
    const conPlantilla: CronogramaParaAsociar = {
      ...libre,
      inicioPlantilla: '2026-01-05',
      finPlantilla: '2026-03-30',
    };

    it('acepta un programa que dura lo mismo que la plantilla', async () => {
      const { useCase } = preparar(conPlantilla);
      await expect(
        useCase.crear(ctx, {
          ...datos,
          fecha_inicio_programa: '2099-02-01',
          fecha_fin_programa: '2099-04-26',
        }),
      ).resolves.toMatchObject({ fecha_fin_programa: '2099-04-26' });
    });

    it('rechaza otro rango con las fechas esperadas en el mensaje', async () => {
      const { useCase, cohortes } = preparar(conPlantilla);
      await expect(
        rechazo(
          useCase.crear(ctx, {
            ...datos,
            fecha_inicio_programa: '2099-02-01',
            fecha_fin_programa: '2099-05-01',
          }),
        ),
      ).resolves.toEqual({
        status: 422,
        statusCode: 422,
        codigo: 'FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA',
        mensaje:
          'Las fechas no coinciden con el cronograma «Programa 12 semanas», que dura 85 días, de la primera a la última unidad (ambas incluidas): si el programa inicia el 2099-02-01, debe terminar el 2099-04-26.',
        detalles: {
          nombre_cronograma: 'Programa 12 semanas',
          duracion_dias: 85,
          fecha_inicio_programa: '2099-02-01',
          fecha_fin_esperada: '2099-04-26',
        },
      });
      expect(cohortes.crear).not.toHaveBeenCalled();
    });

    it('no revisa la duración si la edición no toca fechas ni cronograma', async () => {
      const { useCase } = preparar(conPlantilla);
      await expect(
        useCase.actualizar(ctx, 'cohorte-1', { nombre_cohorte: 'Renombrada' }),
      ).resolves.toMatchObject({ nombre_cohorte: 'Renombrada' });
    });

    it('la revisa si la edición cambia la fecha de fin', async () => {
      const { useCase } = preparar(conPlantilla);
      await expect(
        rechazo(
          useCase.actualizar(ctx, 'cohorte-1', {
            fecha_fin_programa: '2099-07-01',
          }),
        ),
      ).resolves.toMatchObject({
        codigo: 'FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA',
      });
    });
  });

  it('permite mover la fecha de inicio de un programa que no ha empezado', async () => {
    const { useCase } = preparar();
    await expect(
      useCase.actualizar(ctx, 'cohorte-1', {
        fecha_inicio_programa: '2099-01-15',
      }),
    ).resolves.toMatchObject({ fecha_inicio_programa: '2099-01-15' });
  });

  it('rechaza mover la fecha de inicio de un programa que ya empezó y nombra la cohorte', async () => {
    const { useCase, cohortes } = preparar();
    cohortes.buscarParaActualizar.mockResolvedValue({
      ...existente,
      fecha_inicio_programa: '2020-01-01',
    });
    await expect(
      rechazo(
        useCase.actualizar(ctx, 'cohorte-1', {
          fecha_inicio_programa: '2020-02-01',
        }),
      ),
    ).resolves.toMatchObject({
      status: 409,
      codigo: 'FECHA_INICIO_COHORTE_NO_EDITABLE',
      mensaje: expect.stringContaining(
        'La cohorte «Cohorte 2099-I» empezó el 2020-01-01',
      ) as unknown,
    });
    expect(cohortes.actualizar).not.toHaveBeenCalled();
  });
});
