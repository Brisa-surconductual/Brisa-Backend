import { Injectable, Logger } from '@nestjs/common';
import { RecuperacionRepository } from '../../domain/repositories/recuperacion.repository';
import { SolicitudRecuperacion } from '../../domain/entities/solicitud-recuperacion.entity';
import { CorreoElectronico } from '../../domain/value-objects/correo_electronico.vo';
import { SolicitarRecuperacionDtoRequest } from '../dto/solicitar-recuperacion.dto-request';
import { SolicitarRecuperacionDtoResponse } from '../dto/solicitar-recuperacion.dto-response';
import { RecoveryTokenGenerator } from '../ports/passhwor-recovery-token-generator';
import {
  EmailService,
  type MotivoRecuperacionNoDisponible,
} from '../ports/email';
import { RecoveryCodeHasher } from '../ports/recovery-code-hasher';
import { EstadoCuenta } from '../../domain/enums/estado-cuenta';
import { VerificacionCaptchaService } from '../services/verificacion-captcha.service';
import { validarLimitesRecuperacion } from '../../domain/policies/solicitud-recuperacion.policy';
import { FalloOperacionUsuarioException } from '../ports/errores-operacion-usuarios';

type AvisoRecuperacion =
  | { correo: string; codigo: string }
  | { correo: string; estado: MotivoRecuperacionNoDisponible }
  | null;

@Injectable()
export class RecuperacionUseCase {
  private readonly logger = new Logger(RecuperacionUseCase.name);
  constructor(
    private readonly recuperacionRepository: RecuperacionRepository,
    private readonly recoveryTokenGenerator: RecoveryTokenGenerator,
    private readonly emailService: EmailService,
    private readonly recoveryCodeHasher: RecoveryCodeHasher,
    private readonly captcha: VerificacionCaptchaService,
  ) {}

  async execute(
    solicitud: SolicitarRecuperacionDtoRequest,
    direccionIp: string,
  ): Promise<SolicitarRecuperacionDtoResponse> {
    const correo = solicitud.correoElectronico.trim().toLowerCase();
    const ip = direccionIp.replace(/^::ffff:(?=\d+\.)/u, '');
    // Antes de los límites y de buscar la cuenta (RF-07).
    await this.captcha.exigir(solicitud.captchaToken, ip);
    const aviso =
      await this.recuperacionRepository.ejecutarSolicitud<AvisoRecuperacion>(
        correo,
        async (tx) => {
          validarLimitesRecuperacion(tx.intentos, ip, tx.ahora);
          const cuenta = tx.cuenta;
          if (!cuenta || cuenta.estado !== EstadoCuenta.ACTIVA) {
            await tx.invalidarCodigos();
            await tx.registrarSinCodigo(ip);
            if (
              cuenta?.estado === EstadoCuenta.BLOQUEADA ||
              cuenta?.estado === EstadoCuenta.INACTIVA
            ) {
              return { correo: cuenta.correo, estado: cuenta.estado };
            }
            return null;
          }

          await tx.invalidarCodigos();
          // El contrato legado exige un hash único global. Las colisiones se
          // reintentan dentro de la transacción, sin invalidaciones parciales.
          for (let intento = 0; intento < 5; intento++) {
            const codigo = this.recoveryTokenGenerator.generarToken();
            const codigoHash = await this.recoveryCodeHasher.hash(codigo);
            const nueva = SolicitudRecuperacion.crear(
              new CorreoElectronico(cuenta.correo),
              ip,
              cuenta.idUsuario,
              codigoHash,
              tx.ahora,
            );
            if (await tx.guardarCodigo(nueva))
              return { correo: cuenta.correo, codigo };
          }
          throw new FalloOperacionUsuarioException(
            'NO_DISPONIBLE',
            'No fue posible procesar la solicitud de recuperación.',
            'RECUPERACION_NO_DISPONIBLE',
            new Error('No se obtuvo un código de recuperación único.'),
          );
        },
      );

    if (aviso) {
      try {
        if ('codigo' in aviso) {
          await this.emailService.enviarRecuperacionContrasena(
            aviso.correo,
            aviso.codigo,
          );
        } else {
          await this.emailService.enviarRecuperacionNoDisponible(
            aviso.correo,
            aviso.estado,
          );
        }
      } catch {
        // La respuesta pública tampoco revela la existencia por fallos de correo.
        this.logger.warn('No se pudo entregar un correo de recuperación.');
      }
    }

    return SolicitarRecuperacionDtoResponse.crear();
  }
}
