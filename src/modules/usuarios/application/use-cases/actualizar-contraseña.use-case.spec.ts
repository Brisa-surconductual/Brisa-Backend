import { ActualizarContrasenaUseCase } from './actualizar-contraseña.use-case';
import { RecuperacionRepository } from '../../domain/repositories/recuperacion.repository';
import type { RestablecimientoRecuperacionTransaccion } from '../../domain/repositories/restablecimiento-recuperacion-transaccion';
import { SolicitudRecuperacion } from '../../domain/entities/solicitud-recuperacion.entity';
import { EstadoCuenta } from '../../domain/enums/estado-cuenta';
import { EstadoCodigo } from '../../domain/enums/estado-codigo-enum';
import { CorreoElectronico } from '../../domain/value-objects/correo_electronico.vo';

describe('RF-07: restablecimiento protegido', () => {
  const ahora = new Date('2026-12-18T13:00:00Z');
  const correo = 'qa@example.com';
  const dto = {
    correoElectronico: ' QA@EXAMPLE.COM ',
    codigo: '123456',
    nuevaContrasena: 'Segura123!',
  };
  const solicitud = SolicitudRecuperacion.crear(
    new CorreoElectronico(correo),
    '192.0.2.1',
    'usuario',
    'codigo-hash',
    ahora,
  );
  const registrarFallo = jest.fn<Promise<void>, [SolicitudRecuperacion]>();
  const guardarRestablecimiento = jest.fn<
    Promise<void>,
    [SolicitudRecuperacion, string]
  >();
  const compare = jest.fn<Promise<boolean>, [string, string]>();
  const hash = jest.fn<Promise<string>, [string]>();
  let tx: RestablecimientoRecuperacionTransaccion;
  const ejecutar = jest.fn(
    (
      _correo: string,
      accion: (t: RestablecimientoRecuperacionTransaccion) => Promise<boolean>,
    ) => accion(tx),
  );
  const caso = new ActualizarContrasenaUseCase(
    { ejecutarRestablecimiento: ejecutar } as unknown as RecuperacionRepository,
    { hash, compare: jest.fn() },
    { hash: jest.fn(), compare },
  );

  beforeEach(() => {
    jest.clearAllMocks();
    tx = {
      ahora,
      estadoCuenta: EstadoCuenta.ACTIVA,
      solicitud,
      registrarFallo,
      guardarRestablecimiento,
    };
    compare.mockResolvedValue(true);
    hash.mockResolvedValue('nueva-hash');
    registrarFallo.mockResolvedValue(undefined);
    guardarRestablecimiento.mockResolvedValue(undefined);
  });

  it('usa la cuenta del correo normalizado y consume el código junto con la contraseña', async () => {
    await expect(caso.execute(dto)).resolves.toEqual({
      mensaje: 'Contraseña actualizada correctamente.',
    });
    expect(ejecutar).toHaveBeenCalledWith(correo, expect.any(Function));
    expect(compare).toHaveBeenCalledWith(dto.codigo, solicitud.codigoHash);
    expect(guardarRestablecimiento).toHaveBeenCalledWith(
      solicitud,
      'nueva-hash',
    );
    expect(registrarFallo).not.toHaveBeenCalled();
  });

  it('confirma el fallo en la transacción antes de devolver el error genérico', async () => {
    compare.mockResolvedValue(false);
    await expect(caso.execute(dto)).rejects.toMatchObject({
      codigo: 'CODIGO_RECUPERACION_INVALIDO',
    });
    await expect(ejecutar.mock.results[0].value).resolves.toBe(false);
    expect(registrarFallo).toHaveBeenCalledWith(solicitud);
    expect(hash).not.toHaveBeenCalled();
    expect(guardarRestablecimiento).not.toHaveBeenCalled();
  });

  it.each([
    EstadoCuenta.BLOQUEADA,
    EstadoCuenta.INACTIVA,
    EstadoCuenta.PENDIENTE_ACTIVACION,
  ])(
    'rechaza cuenta %s sin modificar contraseña ni contador',
    async (estadoCuenta) => {
      tx = { ...tx, estadoCuenta };
      await expect(caso.execute(dto)).rejects.toMatchObject({
        codigo: 'CODIGO_RECUPERACION_INVALIDO',
      });
      expect(compare).not.toHaveBeenCalled();
      expect(registrarFallo).not.toHaveBeenCalled();
      expect(guardarRestablecimiento).not.toHaveBeenCalled();
    },
  );

  it.each([
    null,
    solicitud.marcarComoUsada(),
    solicitud.marcarComoExpirada(),
    new SolicitudRecuperacion(
      solicitud.idSolicitudRecuperacion,
      solicitud.correoElectronico,
      solicitud.idUsuario,
      solicitud.direccionIp,
      solicitud.codigoHash,
      solicitud.fechaSolicitud,
      solicitud.fechaExpiracion,
      EstadoCodigo.ACTIVO,
      5,
    ),
  ])('rechaza una solicitud ausente o agotada', async (invalida) => {
    tx = { ...tx, solicitud: invalida };
    await expect(caso.execute(dto)).rejects.toMatchObject({
      codigo: 'CODIGO_RECUPERACION_INVALIDO',
    });
    expect(compare).not.toHaveBeenCalled();
    expect(registrarFallo).not.toHaveBeenCalled();
  });

  it('rechaza el código al alcanzar el instante de vencimiento', async () => {
    tx = { ...tx, ahora: solicitud.fechaExpiracion };
    await expect(caso.execute(dto)).rejects.toMatchObject({
      codigo: 'CODIGO_RECUPERACION_INVALIDO',
    });
    expect(compare).not.toHaveBeenCalled();
    expect(registrarFallo).not.toHaveBeenCalled();
  });
});
