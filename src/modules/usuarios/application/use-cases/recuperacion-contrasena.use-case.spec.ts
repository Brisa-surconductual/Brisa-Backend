import { Logger } from '@nestjs/common';
import { RecuperacionUseCase } from './recuperacion-contrasena.use-case';
import type { VerificacionCaptchaService } from '../services/verificacion-captcha.service';
import { RecuperacionRepository } from '../../domain/repositories/recuperacion.repository';
import type { SolicitudRecuperacionTransaccion } from '../../domain/repositories/solicitud-recuperacion-transaccion';
import { EstadoCuenta } from '../../domain/enums/estado-cuenta';
import type { SolicitudRecuperacion } from '../../domain/entities/solicitud-recuperacion.entity';
import { SolicitarRecuperacionDtoResponse } from '../dto/solicitar-recuperacion.dto-response';

describe('RF-07: solicitud de recuperación segura', () => {
  const correo = 'usuario@example.com';
  const ip = '192.0.2.1';
  const ahora = new Date('2026-12-17T18:00:00Z');
  let tx: Pick<
    SolicitudRecuperacionTransaccion,
    'ahora' | 'cuenta' | 'intentos'
  > & {
    invalidarCodigos: jest.Mock<Promise<void>, []>;
    registrarSinCodigo: jest.Mock<Promise<void>, [string]>;
    guardarCodigo: jest.Mock<Promise<boolean>, [SolicitudRecuperacion]>;
  };
  let servicio: RecuperacionUseCase;
  let generar: jest.Mock<string, []>;
  let email: {
    enviarRecuperacionContrasena: jest.Mock<Promise<void>, [string, string]>;
    enviarRecuperacionNoDisponible: jest.Mock<
      Promise<void>,
      [string, EstadoCuenta.BLOQUEADA | EstadoCuenta.INACTIVA]
    >;
  };
  let ejecutar: jest.Mock;

  beforeEach(() => {
    tx = {
      ahora,
      cuenta: { idUsuario: 'cuenta', correo, estado: EstadoCuenta.ACTIVA },
      intentos: [],
      invalidarCodigos: jest
        .fn<Promise<void>, []>()
        .mockResolvedValue(undefined),
      registrarSinCodigo: jest
        .fn<Promise<void>, [string]>()
        .mockResolvedValue(undefined),
      guardarCodigo: jest
        .fn<Promise<boolean>, [unknown]>()
        .mockResolvedValue(true),
    };
    ejecutar = jest.fn(
      (
        _correo: string,
        accion: (t: SolicitudRecuperacionTransaccion) => Promise<unknown>,
      ) => accion(tx),
    );
    generar = jest.fn(() => '012345');
    email = {
      enviarRecuperacionContrasena: jest
        .fn<Promise<void>, [string, string]>()
        .mockResolvedValue(undefined),
      enviarRecuperacionNoDisponible: jest
        .fn<
          Promise<void>,
          [string, EstadoCuenta.BLOQUEADA | EstadoCuenta.INACTIVA]
        >()
        .mockResolvedValue(undefined),
    };
    servicio = new RecuperacionUseCase(
      { ejecutarSolicitud: ejecutar } as unknown as RecuperacionRepository,
      { generarToken: generar },
      email,
      {
        hash: jest
          .fn<Promise<string>, [string]>()
          .mockResolvedValue('hash-del-codigo'),
        compare: jest.fn<Promise<boolean>, [string, string]>(),
      },
      { exigir: jest.fn() } as unknown as VerificacionCaptchaService,
    );
  });
  afterEach(() => jest.restoreAllMocks());

  it('normaliza correo e IP y persiste solamente el hash con vigencia de 15 minutos', async () => {
    await expect(
      servicio.execute(
        { correoElectronico: ' USUARIO@EXAMPLE.COM ' },
        '::ffff:' + ip,
      ),
    ).resolves.toEqual(SolicitarRecuperacionDtoResponse.crear());
    expect(ejecutar).toHaveBeenCalledWith(correo, expect.any(Function));
    expect(tx.guardarCodigo).toHaveBeenCalledWith(
      expect.objectContaining({
        direccionIp: ip,
        codigoHash: 'hash-del-codigo',
        fechaSolicitud: ahora,
        fechaExpiracion: new Date(ahora.getTime() + 900_000),
      }),
    );
    expect(tx.invalidarCodigos).toHaveBeenCalledTimes(1);
    expect(email.enviarRecuperacionContrasena).toHaveBeenCalledWith(
      correo,
      '012345',
    );
  });

  it.each([null, EstadoCuenta.PENDIENTE_ACTIVACION])(
    'no genera código ni revela una cuenta %s',
    async (estado) => {
      tx = {
        ...tx,
        cuenta: estado ? { idUsuario: 'cuenta', correo, estado } : null,
      };
      await expect(
        servicio.execute({ correoElectronico: correo }, ip),
      ).resolves.toEqual(SolicitarRecuperacionDtoResponse.crear());
      expect(tx.registrarSinCodigo).toHaveBeenCalledWith(ip);
      expect(generar).not.toHaveBeenCalled();
      expect(email.enviarRecuperacionContrasena).not.toHaveBeenCalled();
      expect(email.enviarRecuperacionNoDisponible).not.toHaveBeenCalled();
    },
  );

  it.each([EstadoCuenta.BLOQUEADA, EstadoCuenta.INACTIVA] as const)(
    'notifica solo por correo el estado %s',
    async (estado) => {
      tx = { ...tx, cuenta: { idUsuario: 'cuenta', correo, estado } };
      await expect(
        servicio.execute({ correoElectronico: correo }, ip),
      ).resolves.toEqual(SolicitarRecuperacionDtoResponse.crear());
      expect(generar).not.toHaveBeenCalled();
      expect(tx.guardarCodigo).not.toHaveBeenCalled();
      expect(email.enviarRecuperacionContrasena).not.toHaveBeenCalled();
      expect(email.enviarRecuperacionNoDisponible).toHaveBeenCalledWith(
        correo,
        estado,
      );
    },
  );

  it('rechaza la cuarta solicitud antes de escribir, generar o enviar correo', async () => {
    tx = {
      ...tx,
      intentos: Array.from({ length: 3 }, () => ({
        fecha: ahora,
        direccionIp: ip,
      })),
    };
    await expect(
      servicio.execute({ correoElectronico: correo }, ip),
    ).rejects.toMatchObject({ tipo: 'LIMITE_EXCEDIDO' });
    expect(tx.invalidarCodigos).not.toHaveBeenCalled();
    expect(generar).not.toHaveBeenCalled();
    expect(email.enviarRecuperacionContrasena).not.toHaveBeenCalled();
  });

  it('reintenta una colisión y solo envía el código persistido', async () => {
    tx.guardarCodigo.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    generar.mockReturnValueOnce('111111').mockReturnValueOnce('222222');
    await servicio.execute({ correoElectronico: correo }, ip);
    expect(email.enviarRecuperacionContrasena).toHaveBeenCalledTimes(1);
    expect(email.enviarRecuperacionContrasena).toHaveBeenCalledWith(
      correo,
      '222222',
    );
  });

  it('propaga el agotamiento de colisiones para revertir la transacción', async () => {
    tx.guardarCodigo.mockResolvedValue(false);
    await expect(
      servicio.execute({ correoElectronico: correo }, ip),
    ).rejects.toMatchObject({ codigo: 'RECUPERACION_NO_DISPONIBLE' });
    expect(tx.guardarCodigo).toHaveBeenCalledTimes(5);
    expect(email.enviarRecuperacionContrasena).not.toHaveBeenCalled();
  });

  it('no envía correo si falla la persistencia', async () => {
    tx.guardarCodigo.mockRejectedValue(new Error('fallo de persistencia'));
    await expect(
      servicio.execute({ correoElectronico: correo }, ip),
    ).rejects.toThrow('fallo de persistencia');
    expect(email.enviarRecuperacionContrasena).not.toHaveBeenCalled();
  });

  it.each([EstadoCuenta.ACTIVA, EstadoCuenta.BLOQUEADA] as const)(
    'mantiene la respuesta genérica ante fallo de correo (%s)',
    async (estado) => {
      tx = { ...tx, cuenta: { idUsuario: 'cuenta', correo, estado } };
      email.enviarRecuperacionContrasena.mockRejectedValue(
        new Error('datos privados del proveedor'),
      );
      email.enviarRecuperacionNoDisponible.mockRejectedValue(
        new Error('datos privados del proveedor'),
      );
      const log = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      await expect(
        servicio.execute({ correoElectronico: correo }, ip),
      ).resolves.toEqual(SolicitarRecuperacionDtoResponse.crear());
      expect(log).toHaveBeenCalledWith(
        'No se pudo entregar un correo de recuperación.',
      );
    },
  );
});
