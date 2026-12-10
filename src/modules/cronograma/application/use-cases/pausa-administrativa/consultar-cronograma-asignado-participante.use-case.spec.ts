import { comoHttpException } from '../../../../../../test/support/excepciones-http';
import { CohorteParticipanteEnMemoria } from '../../../../../../test/support/cohorte-participante.fake';
import { EstadoCronograma } from '../../../domain/enums/estado-cronograma.enum';
import { PausaAdministrativaRepository } from '../../../domain/repositories/pausa-administrativa.repository';
import { CronogramaAsignadoUsuario } from '../../../domain/results/cronograma-asignado-usuario';
import { PausaAdministrativaException } from '../../exceptions/pausa-administrativa.exception';
import { ConsultarCronogramaAsignadoParticipanteUseCase } from './consultar-cronograma-asignado-participante.use-case';

describe('ConsultarCronogramaAsignadoParticipanteUseCase (RF-22B)', () => {
  const idUsuario = '00000000-0000-4000-8000-000000000001';
  const idCronograma = '00000000-0000-4000-8000-000000000009';
  const fechaInicioUsuario = new Date('2027-02-01T05:00:00.000Z');
  const repository: jest.Mocked<PausaAdministrativaRepository> = {
    buscarCronogramaAsignado: jest.fn(),
    buscarPausaSolapada: jest.fn(),
    crear: jest.fn(),
    listarPorUsuario: jest.fn(),
    anular: jest.fn(),
    listarPausasAdministrativas: jest.fn(),
  };
  const useCase = new ConsultarCronogramaAsignadoParticipanteUseCase(
    repository,
    new CohorteParticipanteEnMemoria({
      [idUsuario]: { id_cohorte: 'c1', nombre_cohorte: 'Cohorte 2027-1' },
    }),
  );
  const unidades = [
    {
      fechaInicio: new Date('2026-01-01T00:00:00.000Z'),
      fechaFin: new Date('2026-01-15T00:00:00.000Z'),
    },
    {
      fechaInicio: new Date('2026-01-15T00:00:00.000Z'),
      fechaFin: new Date('2026-01-29T00:00:00.000Z'),
    },
  ];

  function cronograma(
    estado: EstadoCronograma,
    unidadesCronograma = unidades,
  ): CronogramaAsignadoUsuario {
    return new CronogramaAsignadoUsuario(
      '00000000-0000-4000-8000-000000000003',
      idCronograma,
      'Cohorte 2027-1',
      estado,
      fechaInicioUsuario,
      unidadesCronograma,
    );
  }

  /** El GET muestra el mismo texto que rechazaría el POST. */
  function mensajeDelPost(error: PausaAdministrativaException): string {
    return (comoHttpException(error).getResponse() as { mensaje: string })
      .mensaje;
  }

  beforeEach(() => jest.clearAllMocks());

  it('retorna el cronograma activo con su rango efectivo y permite registrar pausas', async () => {
    repository.buscarCronogramaAsignado.mockResolvedValue({
      idUsuario,
      cronograma: cronograma(EstadoCronograma.ACTIVO),
    });

    await expect(useCase.execute(idUsuario)).resolves.toEqual({
      tiene_cronograma: true,
      id_cronograma: idCronograma,
      nombre_cronograma: 'Cohorte 2027-1',
      estado_cronograma: EstadoCronograma.ACTIVO,
      fecha_inicio_usuario: fechaInicioUsuario,
      fecha_fin_usuario: new Date('2027-03-02T05:00:00.000Z'),
      puede_registrar_pausa: true,
      motivo_no_disponible: null,
      mensaje_no_disponible: null,
      cohorte: { id_cohorte: 'c1', nombre_cohorte: 'Cohorte 2027-1' },
    });
  });

  it('informa las fechas de un cronograma inactivo, sin permitir registrar', async () => {
    repository.buscarCronogramaAsignado.mockResolvedValue({
      idUsuario,
      cronograma: cronograma(EstadoCronograma.INACTIVO),
    });

    await expect(useCase.execute(idUsuario)).resolves.toMatchObject({
      tiene_cronograma: true,
      estado_cronograma: EstadoCronograma.INACTIVO,
      fecha_fin_usuario: new Date('2027-03-02T05:00:00.000Z'),
      puede_registrar_pausa: false,
      motivo_no_disponible: 'CRONOGRAMA_NO_ACTIVO',
      mensaje_no_disponible: mensajeDelPost(
        PausaAdministrativaException.cronogramaNoActivo(
          'Cohorte 2027-1',
          'INACTIVO',
        ),
      ),
    });
  });

  it('deja la fecha de fin en null si el cronograma no tiene unidades temporales', async () => {
    repository.buscarCronogramaAsignado.mockResolvedValue({
      idUsuario,
      cronograma: cronograma(EstadoCronograma.ACTIVO, []),
    });

    await expect(useCase.execute(idUsuario)).resolves.toMatchObject({
      tiene_cronograma: true,
      fecha_inicio_usuario: fechaInicioUsuario,
      fecha_fin_usuario: null,
      puede_registrar_pausa: false,
      motivo_no_disponible: 'CRONOGRAMA_SIN_UNIDADES',
      mensaje_no_disponible: mensajeDelPost(
        PausaAdministrativaException.cronogramaSinUnidades('Cohorte 2027-1'),
      ),
    });
  });

  it('responde sin cronograma cuando el participante no tiene uno asignado', async () => {
    repository.buscarCronogramaAsignado.mockResolvedValue({
      idUsuario,
      cronograma: null,
    });

    await expect(useCase.execute(idUsuario)).resolves.toEqual({
      tiene_cronograma: false,
      id_cronograma: null,
      nombre_cronograma: null,
      estado_cronograma: null,
      fecha_inicio_usuario: null,
      fecha_fin_usuario: null,
      puede_registrar_pausa: false,
      motivo_no_disponible: 'SIN_CRONOGRAMA_ASIGNADO',
      mensaje_no_disponible: mensajeDelPost(
        PausaAdministrativaException.sinCronogramaAsignado(),
      ),
      cohorte: { id_cohorte: 'c1', nombre_cohorte: 'Cohorte 2027-1' },
    });
  });

  it('retorna 404 PARTICIPANTE_NO_ENCONTRADO si el usuario no existe o no es estudiante', async () => {
    repository.buscarCronogramaAsignado.mockResolvedValue(null);

    const error = (await useCase
      .execute(idUsuario)
      .catch((e: unknown) => e)) as PausaAdministrativaException;

    expect(error).toBeInstanceOf(PausaAdministrativaException);
    expect(comoHttpException(error).getResponse()).toEqual({
      status: 404,
      codigo: 'PARTICIPANTE_NO_ENCONTRADO',
      mensaje: 'El participante seleccionado no existe o no es un estudiante.',
    });
  });

  it('oculta fallos inesperados con 500 ERROR_CONSULTA_CRONOGRAMA_ASIGNADO', async () => {
    repository.buscarCronogramaAsignado.mockRejectedValue(new Error('db down'));

    const error = (await useCase
      .execute(idUsuario)
      .catch((e: unknown) => e)) as PausaAdministrativaException;

    expect(comoHttpException(error).getResponse()).toMatchObject({
      status: 500,
      codigo: 'ERROR_CONSULTA_CRONOGRAMA_ASIGNADO',
    });
  });
});
