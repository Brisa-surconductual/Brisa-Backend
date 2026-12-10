import { comoHttpException } from '../../../../../../test/support/excepciones-http';
import { PausaAdministrativa } from '../../../domain/entities/pausa-administrativa.entity';
import { EstadoCronograma } from '../../../domain/enums/estado-cronograma.enum';
import { CronogramaUsuarioActivoNoEncontradoException } from '../../../domain/exeption/cronograma/cronograma-usuario-activo-no-encontrado.exception';
import { FechaInicioPausaFueraRangoException } from '../../../domain/exeption/pausa-administrativa/fecha-inicio-pausa-fuera-rango.exception';
import { FechasPausaInvalidasException } from '../../../domain/exeption/pausa-administrativa/fechas-pausa-invalidas.exception';
import { PausaAdministrativaSolapadaException } from '../../../domain/exeption/pausa-administrativa/pausa-administrativa-solapada.exception';
import { PausaAdministrativaRepository } from '../../../domain/repositories/pausa-administrativa.repository';
import { CronogramaAsignadoUsuario } from '../../../domain/results/cronograma-asignado-usuario';
import { PausaAdministrativaException } from '../../exceptions/pausa-administrativa.exception';
import { RegistrarPausaAdministrativaUseCase } from './registrar-pausa-administrativa.use-case';

describe('RegistrarPausaAdministrativaUseCase (RF-22B)', () => {
  const idUsuario = '00000000-0000-4000-8000-000000000001';
  const idAdministrador = '00000000-0000-4000-8000-000000000002';
  const idCronogramaUsuario = '00000000-0000-4000-8000-000000000003';
  const idCronograma = '00000000-0000-4000-8000-000000000009';
  const repository: jest.Mocked<PausaAdministrativaRepository> = {
    buscarCronogramaAsignado: jest.fn(),
    buscarPausaSolapada: jest.fn(),
    crear: jest.fn(),
    listarPorUsuario: jest.fn(),
    anular: jest.fn(),
    listarPausasAdministrativas: jest.fn(),
  };
  const useCase = new RegistrarPausaAdministrativaUseCase(repository);
  const pausaValida = {
    fecha_inicio_pausa: new Date('2026-09-10T17:00:00.000Z'),
    fecha_fin_pausa: new Date('2026-09-12T17:00:00.000Z'),
    motivo_pausa: 'Incapacidad médica',
  };

  /** Rango efectivo: 01/09/2026 12:00 (Bogotá) + 31 días (el 31/01 cuenta) = 02/10/2026 12:00. */
  function crearCronograma(
    estado = EstadoCronograma.ACTIVO,
    unidades = [
      {
        fechaInicio: new Date('2026-01-01T00:00:00.000Z'),
        fechaFin: new Date('2026-01-31T00:00:00.000Z'),
      },
    ],
  ): CronogramaAsignadoUsuario {
    return new CronogramaAsignadoUsuario(
      idCronogramaUsuario,
      idCronograma,
      'Cohorte 2026-2',
      estado,
      new Date('2026-09-01T17:00:00.000Z'),
      unidades,
    );
  }

  async function capturarError(
    dto = pausaValida,
  ): Promise<PausaAdministrativaException> {
    const error: unknown = await useCase
      .execute(idUsuario, idAdministrador, dto)
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(error).toBeInstanceOf(PausaAdministrativaException);
    return error as PausaAdministrativaException;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    repository.buscarCronogramaAsignado.mockResolvedValue({
      idUsuario,
      cronograma: crearCronograma(),
    });
    repository.buscarPausaSolapada.mockResolvedValue(null);
    repository.crear.mockImplementation((pausa) => Promise.resolve(pausa));
  });

  it('registra la pausa usando el administrador autenticado y el cronograma resuelto', async () => {
    const resultado = await useCase.execute(idUsuario, idAdministrador, {
      ...pausaValida,
      motivo_pausa: '  Incapacidad médica  ',
    });

    const pausaCreada = repository.crear.mock.calls[0][0];
    expect(pausaCreada).toMatchObject({
      id_usuario: idUsuario,
      id_cronograma_usuario: idCronogramaUsuario,
      id_usuario_administrativo: idAdministrador,
      motivo_pausa: 'Incapacidad médica',
      estado_pausa: 'ACTIVA',
    });
    expect(resultado).toMatchObject({
      id_pausa: pausaCreada.id_pausa,
      mensaje: 'Pausa administrativa registrada correctamente.',
    });
  });

  it('retorna 404 PARTICIPANTE_NO_ENCONTRADO si el usuario no existe o no es estudiante', async () => {
    repository.buscarCronogramaAsignado.mockResolvedValue(null);

    const error = await capturarError();

    expect(comoHttpException(error).getStatus()).toBe(404);
    expect(comoHttpException(error).getResponse()).toEqual({
      status: 404,
      codigo: 'PARTICIPANTE_NO_ENCONTRADO',
      mensaje: 'El participante seleccionado no existe o no es un estudiante.',
    });
    expect(repository.crear.mock.calls).toHaveLength(0);
  });

  it('retorna 422 SIN_CRONOGRAMA_ASIGNADO si el participante no tiene cronograma', async () => {
    repository.buscarCronogramaAsignado.mockResolvedValue({
      idUsuario,
      cronograma: null,
    });

    const error = await capturarError();

    expect(comoHttpException(error).getResponse()).toEqual({
      status: 422,
      codigo: 'SIN_CRONOGRAMA_ASIGNADO',
      mensaje: 'El participante no tiene un cronograma asignado.',
    });
  });

  it('retorna 422 CRONOGRAMA_NO_ACTIVO con el nombre y el estado del cronograma', async () => {
    repository.buscarCronogramaAsignado.mockResolvedValue({
      idUsuario,
      cronograma: crearCronograma(EstadoCronograma.INACTIVO),
    });

    const error = await capturarError();

    expect(comoHttpException(error).getResponse()).toEqual({
      status: 422,
      codigo: 'CRONOGRAMA_NO_ACTIVO',
      mensaje:
        'El cronograma «Cohorte 2026-2» del participante está INACTIVO; solo se pueden registrar pausas sobre un cronograma ACTIVO.',
    });
  });

  it('retorna 422 CRONOGRAMA_SIN_UNIDADES si el cronograma no tiene unidades temporales', async () => {
    repository.buscarCronogramaAsignado.mockResolvedValue({
      idUsuario,
      cronograma: crearCronograma(EstadoCronograma.ACTIVO, []),
    });

    const error = await capturarError();

    expect(comoHttpException(error).getResponse()).toMatchObject({
      status: 422,
      codigo: 'CRONOGRAMA_SIN_UNIDADES',
    });
    expect(
      (comoHttpException(error).getResponse() as { mensaje: string }).mensaje,
    ).toContain('«Cohorte 2026-2»');
  });

  it.each([
    new Date('2026-09-01T16:59:59.999Z'),
    new Date('2026-10-02T17:00:00.001Z'),
  ])(
    'retorna 422 FECHA_INICIO_FUERA_RANGO con el rango cuando el inicio es %s',
    async (inicio) => {
      const error = await capturarError({
        ...pausaValida,
        fecha_inicio_pausa: inicio,
        fecha_fin_pausa: new Date('2026-10-03T17:00:00.000Z'),
      });

      expect(comoHttpException(error).getResponse()).toEqual({
        status: 422,
        codigo: 'FECHA_INICIO_FUERA_RANGO',
        mensaje:
          'La fecha de inicio de la pausa debe estar entre el 01/09/2026 y el 02/10/2026, rango del cronograma «Cohorte 2026-2» del participante.',
      });
      expect(repository.buscarPausaSolapada.mock.calls).toHaveLength(0);
    },
  );

  it('retorna 400 FECHAS_PAUSA_INVALIDAS si la fecha final es anterior a la inicial', async () => {
    const error = await capturarError({
      ...pausaValida,
      fecha_inicio_pausa: new Date('2026-09-12T17:00:00.000Z'),
      fecha_fin_pausa: new Date('2026-09-10T17:00:00.000Z'),
    });

    expect(comoHttpException(error).getResponse()).toEqual({
      status: 400,
      codigo: 'FECHAS_PAUSA_INVALIDAS',
      mensaje:
        'La fecha de finalización de la pausa no puede ser anterior a la fecha de inicio.',
    });
    expect(repository.buscarCronogramaAsignado.mock.calls).toHaveLength(0);
  });

  it('retorna 409 PAUSA_SOLAPADA con las fechas de la pausa con la que choca', async () => {
    repository.buscarPausaSolapada.mockResolvedValue({
      fechaInicio: new Date('2026-09-11T17:00:00.000Z'),
      fechaFin: new Date('2026-09-15T17:00:00.000Z'),
    });

    const error = await capturarError();

    expect(comoHttpException(error).getResponse()).toEqual({
      status: 409,
      codigo: 'PAUSA_SOLAPADA',
      mensaje:
        'La pausa se solapa con la pausa registrada del 11/09/2026 al 15/09/2026.',
    });
    expect(repository.buscarPausaSolapada.mock.calls[0]).toEqual([
      idCronogramaUsuario,
      pausaValida.fecha_inicio_pausa,
      pausaValida.fecha_fin_pausa,
    ]);
    expect(repository.crear.mock.calls).toHaveLength(0);
  });

  it('permite una pausa instantánea sin consultar solapamientos', async () => {
    const fecha = new Date('2026-09-10T17:00:00.000Z');

    await useCase.execute(idUsuario, idAdministrador, {
      ...pausaValida,
      fecha_inicio_pausa: fecha,
      fecha_fin_pausa: fecha,
    });

    expect(repository.buscarPausaSolapada.mock.calls).toHaveLength(0);
    expect(repository.crear.mock.calls[0][0]).toBeInstanceOf(
      PausaAdministrativa,
    );
  });

  it.each([
    [new PausaAdministrativaSolapadaException(), 409, 'PAUSA_SOLAPADA'],
    [new FechasPausaInvalidasException(), 400, 'FECHAS_PAUSA_INVALIDAS'],
    [
      new FechaInicioPausaFueraRangoException(),
      422,
      'FECHA_INICIO_FUERA_RANGO',
    ],
    [
      new CronogramaUsuarioActivoNoEncontradoException(),
      422,
      'SIN_CRONOGRAMA_ASIGNADO',
    ],
  ])(
    'traduce %p de la persistencia (carrera) a %s %s',
    async (errorPersistencia, status, codigo) => {
      repository.crear.mockRejectedValue(errorPersistencia);

      const error = await capturarError();

      expect(comoHttpException(error).getResponse()).toMatchObject({
        status,
        codigo,
      });
    },
  );

  it('conserva el rango en el mensaje cuando el trigger rechaza el inicio', async () => {
    repository.crear.mockRejectedValue(
      new FechaInicioPausaFueraRangoException(),
    );

    const error = await capturarError();

    expect(
      (comoHttpException(error).getResponse() as { mensaje: string }).mensaje,
    ).toContain('entre el 01/09/2026 y el 02/10/2026');
  });

  it('oculta detalles internos con 500 ERROR_REGISTRO_PAUSA ante un error inesperado', async () => {
    const causa = new Error('database unavailable');
    repository.crear.mockRejectedValue(causa);

    const error = await capturarError();

    expect(comoHttpException(error).getResponse()).toEqual({
      status: 500,
      codigo: 'ERROR_REGISTRO_PAUSA',
      mensaje:
        'No fue posible registrar la pausa administrativa en este momento. Intente nuevamente más tarde.',
    });
    expect(error.cause).toBe(causa);
  });
});
