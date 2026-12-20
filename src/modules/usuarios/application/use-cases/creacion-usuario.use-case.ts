import { Injectable, Logger } from '@nestjs/common';
import { PaseRegistroInvalidoException } from '../exceptions/pase-registro-invalido.exception';
import { ConfiguracionCaptcha } from '../ports/configuracion-captcha';
import { PaseRegistroPort } from '../ports/pase-registro.port';
import { RegistroEstudiantePublisher } from '../ports/registro-estudiante.publisher';
import { UsuarioRepository } from '../../domain/repositories/user.repository';
import { CreacionUsuarioDtoRequest } from '../dto/creacion-usuario.dto-request';
import { CreacionUsuarioDtoResponse } from '../dto/creacion-usuario.dto-response';
import { frecuenciaConsumo } from '../../domain/value-objects/frecuencia-consumo.vo';
import { semestreCursado } from '../../domain/value-objects/semestre-cursado.vo';
import { CorreoDuplicadoException } from '../../domain/exeption/correo-duplicado.exeption';
import { Usuario } from '../../domain/entities/usuarios.entity';
import { CorreoElectronico } from '../../domain/value-objects/correo_electronico.vo';
import { LineaBase } from '../../domain/entities/linea-bases.entity';
import { fechasConsumoCoherentes } from '../../domain/value-objects/fechas-consumo-coherentes.vo';
import { PasswordHasher } from '../ports/password-hasher';
import { ConsentimientosRepository } from '../../domain/repositories/consetimientos.repository';
import { AlcanceSesion } from '../../domain/enums/alcance-sesion.enum';
import { SessionService } from '../services/sesion.service';
import { FechaNacimiento } from '../../domain/value-objects/fecha-nacimiento.vo';
import { EstadoRegistro } from '../../domain/enums/estado-registro.enum';
import { RegistroCompletadoPort } from '../ports/registro-completado.port';
import { idEventoRegistro } from '../services/id-evento-registro';
import { describirError } from '../support/describir-error';

/** Tiempo máximo que el registro espera el aviso a M07. */
const ESPERA_MAXIMA_AVISO_MS = 5_000;

export interface ResultadoCreacionUsuario {
  tokenSesion: string;
  csrfToken: string;
  respuesta: CreacionUsuarioDtoResponse;
}

@Injectable()
export class CreacionUsuarioUseCase {
  private readonly logger = new Logger(CreacionUsuarioUseCase.name);
  constructor(
    private readonly usuarioRepository: UsuarioRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly consentimientosRepository: ConsentimientosRepository,
    private readonly sessionService: SessionService,
    private readonly registroPublisher: RegistroEstudiantePublisher,
    private readonly registroCompletado: RegistroCompletadoPort,
    private readonly configuracionCaptcha: ConfiguracionCaptcha,
    private readonly pases: PaseRegistroPort,
  ) {}

  async execute(
    dto: CreacionUsuarioDtoRequest,
  ): Promise<ResultadoCreacionUsuario> {
    if (
      this.configuracionCaptcha.activo() &&
      !this.pases.esValido(dto.paseRegistro, dto.correoElectronico)
    ) {
      throw new PaseRegistroInvalidoException();
    }

    const correo = new CorreoElectronico(dto.correoElectronico);
    const frecuencia = new frecuenciaConsumo(dto.frecuenciaConsumo);
    const semestre = new semestreCursado(dto.semestre);
    const fechaNacimiento = new FechaNacimiento(dto.fechaNacimiento);

    const fechasCoherentes = new fechasConsumoCoherentes(
      dto.fechaInicioConsumo,
      dto.fechaUltimoConsumo,
    );

    const hash = await this.passwordHasher.hash(dto.contrasena);

    const existe = await this.usuarioRepository.buscarPorCorreo(
      dto.correoElectronico,
    );

    if (existe) {
      throw new CorreoDuplicadoException();
    }

    const idConsentimiento =
      await this.consentimientosRepository.obtenerIdConsitimientoVigente();

    if (!idConsentimiento) {
      throw new ConsentimientoVigenteNoConfiguradoException();
    }

    const usuario = Usuario.crearEstudiante(correo, hash, idConsentimiento);

    const lineaBase = LineaBase.crear(
      usuario.id_usuario,
      dto.ciudad,
      dto.entidad_educativa,
      dto.programa_academico,
      semestre,
      dto.nivelAcademico,
      fechasCoherentes.fechaInicio,
      fechasCoherentes.fechaUltimo,
      dto.motivoInicioConsumo,
      frecuencia,
      fechaNacimiento.getValue(),
    );

    const session = await this.sessionService.crearSesion(
      usuario.id_usuario,
      AlcanceSesion.COMPLETA,
    );

    await this.usuarioRepository.crear(usuario, lineaBase, session.sesion);

    // La PWA invoca este caso al confirmar la revisión final (RF-06).
    // La cuenta, la línea base y la sesión ya quedaron persistidas.
    if (usuario.estadoRegistro === EstadoRegistro.REGISTRO_COMPLETO) {
      await this.avisarRegistroCompletado(usuario);
    }

    try {
      await this.registroPublisher.publicar(usuario.id_usuario);
    } catch {
      // No reportar un registro fallido después de haber persistido la cuenta.
      this.logger.warn(
        'La inicialización del programa quedó pendiente para reintento automático.',
      );
    }

    return {
      tokenSesion: session.tokenSesion,
      csrfToken: session.csrfToken,
      respuesta: CreacionUsuarioDtoResponse.crear(usuario, lineaBase),
    };
  }

  /**
   * Nunca lanza ni retiene el registro más de ESPERA_MAXIMA_AVISO_MS. Pasado el
   * límite el aviso sigue en curso y su fallo, si ocurre, se registra igual.
   */
  private async avisarRegistroCompletado(usuario: Usuario): Promise<void> {
    const idEvento = idEventoRegistro(usuario.id_usuario);
    const aviso = (async () => {
      try {
        await this.registroCompletado.avisarRegistroCompletado({
          id_evento_registro: idEvento,
          id_usuario_estudiante: usuario.id_usuario,
          fecha_registro_completo: usuario.fechaRegistro.toISOString(),
        });
      } catch (error: unknown) {
        this.logger.warn({
          mensaje: 'No fue posible avisar a M07 del registro completado.',
          id_evento_registro: idEvento,
          ...describirError(error),
        });
      }
    })();

    let temporizador: NodeJS.Timeout | undefined;
    const limite = new Promise<void>((resolve) => {
      temporizador = setTimeout(() => {
        this.logger.warn({
          mensaje: 'M07 no respondió a tiempo al aviso de registro completado.',
          id_evento_registro: idEvento,
          espera_ms: ESPERA_MAXIMA_AVISO_MS,
        });
        resolve();
      }, ESPERA_MAXIMA_AVISO_MS);
    });
    await Promise.race([aviso, limite]);
    clearTimeout(temporizador);
  }
}
import { ConsentimientoVigenteNoConfiguradoException } from '../ports/consentimiento-vigente-no-configurado.exception';
