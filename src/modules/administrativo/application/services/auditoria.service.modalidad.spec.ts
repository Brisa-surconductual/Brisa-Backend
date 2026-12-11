import type { Prisma } from '@prisma/client';
import type {
  BitacoraRepository,
  ColaAuditoriaPort,
} from '../ports/auditoria.port';
import { AuditoriaService } from './auditoria.service';

describe('AuditoriaService: modalidad de acceso individual (R9)', () => {
  const insertar = jest.fn();
  const servicio = new AuditoriaService(
    { insertar } as unknown as BitacoraRepository,
    {} as ColaAuditoriaPort,
  );
  const registrar = (modalidadAcceso?: 'ABIERTA') =>
    servicio.registrar(
      {
        idUsuario: 'id',
        idSesion: null,
        direccionIp: '127.0.0.1',
        ...(modalidadAcceso && { modalidadAcceso }),
      },
      {
        accion: 'CONSULTA_PARTICIPANTE',
        recurso: 'PERFIL_SEGUIMIENTO_INDIVIDUAL',
        estado: 'EXITOSA',
        detalle: { consulta: 'PERFIL_SEGUIMIENTO', codigo_participante: 'P-1' },
      },
      { modo: 'SINCRONO', tx: {} as Prisma.TransactionClient },
    );

  beforeEach(() => insertar.mockReset());

  it('la deja en el detalle sin tratarla como columna', async () => {
    await registrar('ABIERTA');
    const [, registro] = insertar.mock.calls[0] as [unknown, object];
    expect(registro).toMatchObject({
      detalle: {
        consulta: 'PERFIL_SEGUIMIENTO',
        codigo_participante: 'P-1',
        modalidad: 'ABIERTA',
      },
    });
    expect(registro).not.toHaveProperty('modalidadAcceso');
  });

  it('no toca el detalle de las demás acciones', async () => {
    await registrar();
    const [, registro] = insertar.mock.calls[0] as [
      unknown,
      { detalle: object },
    ];
    expect(registro.detalle).not.toHaveProperty('modalidad');
  });
});
