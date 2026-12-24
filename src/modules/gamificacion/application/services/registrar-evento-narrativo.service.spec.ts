import { Logger } from '@nestjs/common';
import { TipoEventoNarrativo } from '../../domain/enums/tipo-evento-narrativo.enum';
import type { EventoNarrativo } from '../../domain/policies/evento-narrativo.policy';
import type { BitacoraNarrativaRepository } from '../../domain/repositories/bitacora-narrativa.repository';
import { RegistrarAccesoAjenoService } from './registrar-acceso-ajeno.service';
import { RegistrarEventoNarrativoService } from './registrar-evento-narrativo.service';

const ANA = '3f6c1a52-8c0e-4a1d-9a55-0d8f9d0a7b11';
const BETO = '7a1b2c3d-1111-4222-8333-444455556666';
const evento: EventoNarrativo = {
  tipo_evento: TipoEventoNarrativo.AVANCE_CAPITULO,
  id_usuario: ANA,
  id_recurso_narrativo: ANA,
  marca_temporal: '2026-12-19T15:00:00.000Z',
};
const actor = {
  idUsuario: ANA,
  idSesionAutenticacion: ANA,
  direccionIp: '127.0.0.1',
};

/** Deja correr el trabajo en segundo plano. */
const vaciar = () => jest.advanceTimersByTimeAsync(0);

describe('RegistrarEventoNarrativoService (RF-119)', () => {
  const encolar = jest.fn<Promise<void>, [unknown]>();
  const insertar = jest.fn<Promise<void>, [unknown]>();
  const tienePerfilActivo = jest.fn<Promise<boolean>, [string]>();
  const auditar = jest.fn<Promise<string>, [unknown]>();
  let servicio: RegistrarEventoNarrativoService;
  let logError: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    encolar.mockReset().mockResolvedValue(undefined);
    insertar.mockReset().mockResolvedValue(undefined);
    tienePerfilActivo.mockReset().mockResolvedValue(true);
    auditar.mockReset().mockResolvedValue('a');
    servicio = new RegistrarEventoNarrativoService(
      { encolar },
      { insertar } as unknown as BitacoraNarrativaRepository,
      { tienePerfilActivo },
      new RegistrarAccesoAjenoService({ registrar: auditar }),
    );
  });

  afterEach(async () => {
    await servicio.onModuleDestroy();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('encola el registro', async () => {
    await servicio.registrar(evento);
    await vaciar();

    expect(encolar).toHaveBeenCalledTimes(1);
    expect(insertar).not.toHaveBeenCalled();
  });

  it('no espera a la cola ni a la base', async () => {
    tienePerfilActivo.mockReturnValue(new Promise(() => undefined));

    await expect(servicio.registrar(evento)).resolves.toBeUndefined();
  });

  it('rechaza al emisor un evento mal formado', async () => {
    await expect(
      servicio.registrar({ ...evento, marca_temporal: '' }),
    ).rejects.toMatchObject({ codigo: 'EVENTO_INCOMPLETO' });
    expect(encolar).not.toHaveBeenCalled();
  });

  it('niega y audita un evento de un usuario distinto al autenticado', async () => {
    await expect(
      servicio.registrar({ ...evento, id_usuario: BETO }, actor),
    ).rejects.toMatchObject({
      codigo: 'EVENTO_DE_OTRO_USUARIO',
      message:
        'No tiene permisos para registrar eventos de auditoría narrativa en nombre de otro usuario.',
    });
    expect(auditar).toHaveBeenCalledWith(
      expect.objectContaining({
        actor,
        accion: 'INTENTO_ACCESO_NO_AUTORIZADO',
        estado: 'DENEGADA',
        severidad: 'ALTA',
      }),
    );
    expect(encolar).not.toHaveBeenCalled();
  });

  it('descarta el evento de quien no tiene un perfil activo', async () => {
    tienePerfilActivo.mockResolvedValue(false);

    await servicio.registrar(evento);
    await vaciar();

    expect(encolar).not.toHaveBeenCalled();
  });

  it.each([
    TipoEventoNarrativo.DESACTIVACION_MODULO,
    TipoEventoNarrativo.GRADUACION_SIMBOLICA,
    TipoEventoNarrativo.GESTION_RECURSO_BRISA,
  ])('registra %s sin exigir perfil activo', async (tipo) => {
    tienePerfilActivo.mockResolvedValue(false);

    await servicio.registrar({ ...evento, tipo_evento: tipo });
    await vaciar();

    expect(tienePerfilActivo).not.toHaveBeenCalled();
    expect(encolar).toHaveBeenCalledTimes(1);
  });

  it('encola si no puede comprobar el perfil', async () => {
    tienePerfilActivo.mockRejectedValue(new Error('sin base'));

    await servicio.registrar(evento);
    await vaciar();

    expect(encolar).toHaveBeenCalledTimes(1);
  });

  it('inserta directo si la cola no está disponible', async () => {
    encolar.mockRejectedValue(new Error('sin Redis'));

    await servicio.registrar(evento);
    await vaciar();

    expect(insertar).toHaveBeenCalledTimes(1);
  });

  it('reintenta hasta que el almacenamiento vuelve', async () => {
    encolar.mockRejectedValue(new Error('sin Redis'));
    insertar.mockRejectedValue(new Error('sin base'));

    await servicio.registrar(evento);
    await jest.advanceTimersByTimeAsync(1000);
    insertar.mockResolvedValue(undefined);
    await jest.advanceTimersByTimeAsync(60_000);

    expect(insertar).toHaveBeenCalledTimes(3);
    expect(logError).not.toHaveBeenCalled();
  });

  it('al apagarse intenta guardar lo pendiente y avisa lo que se pierde', async () => {
    encolar.mockRejectedValue(new Error('sin Redis'));
    insertar.mockRejectedValue(new Error('sin base'));
    await servicio.registrar({ ...evento, id_evento: BETO });
    await vaciar();
    insertar.mockClear();

    await servicio.onModuleDestroy();

    expect(insertar).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith(
      `No se pudo registrar el evento narrativo ${BETO} (AVANCE_CAPITULO).`,
    );
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('deja en el log el id perdido si todo falla, sin datos del estudiante', async () => {
    encolar.mockRejectedValue(new Error('sin Redis'));
    insertar.mockRejectedValue(new Error('sin base'));

    await servicio.registrar({ ...evento, id_evento: BETO });
    await jest.advanceTimersByTimeAsync(60_000);

    expect(logError).toHaveBeenCalledWith(
      `No se pudo registrar el evento narrativo ${BETO} (AVANCE_CAPITULO).`,
    );
  });
});
