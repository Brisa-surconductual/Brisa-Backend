import { FalloOperacionUsuarioException } from '../ports/errores-operacion-usuarios';
import { Injectable } from '@nestjs/common';
import { IntentosAutenticacionRepository } from '../../domain/repositories/intentos-autenticacion.repository';
import { PoliticaIntentosAutenticacion } from '../../domain/policies/intentos-autenticacion.policy';
import { CaptchaPort } from '../ports/captcha.port';
import {
  CaptchaInvalidoException,
  CaptchaNoDisponibleException,
  CaptchaRequeridoException,
  DemasiadosIntentosException,
} from '../../domain/exeption/control-intentos-autenticacion.exception';
import { PasswordHasher } from '../ports/password-hasher';
import { SessionConfig } from '../ports/session-config';
import { SessionTokenGenerator } from '../ports/session-token-generator';
import { SessionTokenHasher } from '../ports/session-token-hasher';
import { CorreoElectronico } from '../../domain/value-objects/correo_electronico.vo';
import { EstadoCuenta } from '../../domain/enums/estado-cuenta';
import { Rol } from '../../domain/enums/rol.enum';
import { EstadoRegistro } from '../../domain/enums/estado-registro.enum';
import { Sesion } from '../../domain/entities/sesiones.entity';
import { CredencialesInvalidasException } from '../../domain/exeption/credenciales-invalidas.exception';
import { IniciarSesionDtoRequest } from '../dto/iniciar-sesion.dto-request';
import {
  IniciarSesionDtoResponse,
  SiguienteAccionSesion,
} from '../dto/iniciar-sesion.dto-response';
import { AlcanceSesion } from '../../domain/enums/alcance-sesion.enum';
import { EstadoRegistroSesionService } from '../services/estado-registro-sesion.service';

const HASH_CREDENCIAL_INEXISTENTE =
  '$2b$12$jurWGh98YEJZnGRrfgi.qOWXK5uNqgLdhSYofSZuW.fwcqE8ZY4ke';

export interface ResultadoInicioSesion {
  tokenSesion: string;
  respuesta: IniciarSesionDtoResponse;
}

@Injectable()
export class IniciarSesionUseCase {
  constructor(
    private readonly intentos: IntentosAutenticacionRepository,
    private readonly politica: PoliticaIntentosAutenticacion,
    private readonly captcha: CaptchaPort,
    private readonly passwordHasher: PasswordHasher,
    private readonly sessionConfig: SessionConfig,
    private readonly sessionTokenGenerator: SessionTokenGenerator,
    private readonly sessionTokenHasher: SessionTokenHasher,
    private readonly estadoRegistroSesion: EstadoRegistroSesionService,
  ) {}

  async execute(
    dto: IniciarSesionDtoRequest,
    ip: string,
  ): Promise<ResultadoInicioSesion> {
    const correo = new CorreoElectronico(
      dto.correoElectronico.trim().toLowerCase(),
    );
    const resultado = await this.intentos.ejecutar(
      correo.value,
      ip,
      async (tx) => {
        const pausa = this.politica.segundosPausa(tx.correo, tx.ahora);
        if (pausa > 0) throw new DemasiadosIntentosException(pausa);

        if (this.politica.requiereCaptcha(tx.correo, tx.ip, tx.ahora)) {
          const token = dto.captchaToken?.trim();
          if (!token) throw new CaptchaRequeridoException();
          if (!(await this.verificarCaptcha(token, ip)))
            throw new CaptchaInvalidoException();
        }

        const usuario = await tx.buscarUsuario();

        const contrasenaValida = await this.passwordHasher.compare(
          dto.contrasena,
          usuario?.contrasenaHash ?? HASH_CREDENCIAL_INEXISTENTE,
        );

        if (
          !usuario ||
          !contrasenaValida ||
          usuario.estadoCuenta !== EstadoCuenta.ACTIVA
        ) {
          const ahora = await tx.obtenerAhora();
          const correoFallido = this.politica.registrarFallo(
            tx.correo,
            ahora,
            'CORREO',
          );
          const ipFallida = this.politica.registrarFallo(tx.ip, ahora, 'IP');
          await tx.registrarFallos(correoFallido, ipFallida);
          const segundos = this.politica.segundosPausa(correoFallido, ahora);
          // El error se devuelve después del commit para conservar el contador y la pausa.
          return segundos > 0
            ? new DemasiadosIntentosException(segundos)
            : new CredencialesInvalidasException(
                this.politica.requiereCaptcha(correoFallido, ipFallida, ahora),
              );
        }

        const rol = String(usuario.rol);
        if (!(Object.values(Rol) as string[]).includes(rol)) {
          throw new FalloOperacionUsuarioException(
            'FALLO_INTERNO',
            'Error en la configuración de roles del usuario. Contacte al administrador del sistema.',
            'ROL_SESION_INVALIDO',
            undefined,
          );
        }

        const estadoRegistro = await this.estadoRegistroSesion.resolver(
          usuario,
          () => tx.obtenerConsentimientoVigente(),
        );
        const flujo = this.obtenerFlujo(estadoRegistro);
        const tokenSesion = this.sessionTokenGenerator.generarToken();
        const csrfToken = this.sessionTokenGenerator.generarToken();
        const tokenHash = await this.sessionTokenHasher.hash(tokenSesion);
        const csrfTokenHash = await this.sessionTokenHasher.hash(csrfToken);

        const idUsuario = usuario.id_usuario;

        const sesion = Sesion.iniciar(
          idUsuario,
          tokenHash,
          csrfTokenHash,
          flujo.alcance,
          this.sessionConfig.obtenerLimiteInactividadMinutos(),
        );

        await tx.crearSesion(sesion);
        await tx.reiniciarCorreo();

        return {
          tokenSesion,
          respuesta: IniciarSesionDtoResponse.crear({
            idUsuario,
            alcance: flujo.alcance,
            estadoRegistro,
            rol,
            siguienteAccion: flujo.siguienteAccion,
            limiteInactividadMinutos: sesion.limite_inactividad_minutos,
            csrfToken,
            mensaje: flujo.mensaje,
          }),
        };
      },
    );
    if (resultado instanceof Error) throw resultado;
    return resultado;
  }

  private async verificarCaptcha(token: string, ip: string): Promise<boolean> {
    const controller = new AbortController();
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.captcha.verificar(token, ip, controller.signal),
        new Promise<never>((_, rechazar) => {
          temporizador = setTimeout(() => {
            rechazar(new CaptchaNoDisponibleException());
            controller.abort();
          }, 3000);
        }),
      ]);
    } catch (cause) {
      if (cause instanceof CaptchaNoDisponibleException) throw cause;
      throw new CaptchaNoDisponibleException(cause);
    } finally {
      if (temporizador) clearTimeout(temporizador);
    }
  }

  private obtenerFlujo(estadoRegistro: EstadoRegistro): {
    alcance: AlcanceSesion;
    siguienteAccion: SiguienteAccionSesion;
    mensaje: string;
  } {
    if (estadoRegistro === EstadoRegistro.PENDIENTE_CONSENTIMIENTO) {
      return {
        alcance: AlcanceSesion.LIMITADA,
        siguienteAccion: 'COMPLETAR_CONSENTIMIENTO',
        mensaje: 'Debe completar el proceso de consentimiento para continuar.',
      };
    }

    if (estadoRegistro === EstadoRegistro.PENDIENTE_REVISION) {
      return {
        alcance: AlcanceSesion.LIMITADA,
        siguienteAccion: 'REVISAR_REGISTRO',
        mensaje: 'Debe completar la revisión de datos para continuar.',
      };
    }

    if (estadoRegistro === EstadoRegistro.REGISTRO_COMPLETO) {
      return {
        alcance: AlcanceSesion.COMPLETA,
        siguienteAccion: 'INGRESAR',
        mensaje: 'Inicio de sesión exitoso.',
      };
    }

    throw new FalloOperacionUsuarioException(
      'FALLO_INTERNO',
      'No fue posible procesar la solicitud en este momento. Intente nuevamente más tarde.',
      'REGISTRO_SESION_INVALIDO',
      undefined,
    );
  }
}
