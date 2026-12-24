import { Logger } from '@nestjs/common';
import { RecursoNarrativoAjenoException } from '../exceptions/recurso-narrativo-ajeno.exception';
import { RegistrarAccesoAjenoService } from './registrar-acceso-ajeno.service';

const actor = {
  idUsuario: '1a7da199-454a-4626-8dff-0a29d0db76c8',
  idSesionAutenticacion: '8a9b0c1d-2e3f-4a4b-8c5d-6e7f8a9b0c1d',
  direccionIp: '127.0.0.1',
};
const idRecurso = 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e51';

const uri = '/m06/celebraciones';

describe('RegistrarAccesoAjenoService (RF-118)', () => {
  const registrar = jest.fn<Promise<string>, [unknown]>();
  const servicio = new RegistrarAccesoAjenoService({
    registrar,
  });

  beforeEach(() => {
    registrar.mockReset().mockResolvedValue('id-auditoria');
  });

  it('registra el intento como denegado y rechaza la petición', async () => {
    await expect(servicio.denegar(actor, idRecurso, uri)).rejects.toThrow(
      RecursoNarrativoAjenoException,
    );
    expect(registrar).toHaveBeenCalledWith({
      actor,
      accion: 'INTENTO_ACCESO_NO_AUTORIZADO',
      recursoAfectado: 'GAMIFICACION',
      idRecurso,
      idParticipante: null,
      estado: 'DENEGADA',
      severidad: 'ALTA',
      detalle: { modulo: 'M-06', motivo: 'RECURSO_NARRATIVO_AJENO', uri },
    });
  });

  it.each([null, 'no-es-un-uuid'])(
    'no guarda como recurso un identificador inválido (%s)',
    async (valor) => {
      await expect(servicio.denegar(actor, valor, uri)).rejects.toThrow(
        RecursoNarrativoAjenoException,
      );
      expect(registrar).toHaveBeenCalledWith(
        expect.objectContaining({ idRecurso: null }),
      );
    },
  );

  it('mantiene el rechazo aunque falle la bitácora y lo deja en el log', async () => {
    const error = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    registrar.mockRejectedValue(new Error('bitácora caída'));

    await expect(servicio.denegar(actor, idRecurso, uri)).rejects.toThrow(
      RecursoNarrativoAjenoException,
    );
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
