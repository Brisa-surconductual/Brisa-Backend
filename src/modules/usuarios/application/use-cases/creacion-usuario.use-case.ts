import { Injectable, Logger } from '@nestjs/common';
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
  ) {}

  async execute(
    dto: CreacionUsuarioDtoRequest,
  ): Promise<ResultadoCreacionUsuario> {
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
      const idEvento = idEventoRegistro(usuario.id_usuario);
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
          error: error instanceof Error ? error.name : 'desconocido',
        });
      }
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
}
import { ConsentimientoVigenteNoConfiguradoException } from '../ports/consentimiento-vigente-no-configurado.exception';
