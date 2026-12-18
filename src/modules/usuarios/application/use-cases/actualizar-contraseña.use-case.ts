import { Injectable } from '@nestjs/common';
import { ActualizacionContrasenaDtoRequest } from '../dto/actualizacion-contrasena.dto-request';
import { ActualizacionContrasenaDtoResponse } from '../dto/actualizacion-contrasena.dto-response';
import { RecuperacionRepository } from '../../domain/repositories/recuperacion.repository';
import { PasswordHasher } from '../ports/password-hasher';
import { RecoveryCodeHasher } from '../ports/recovery-code-hasher';
import { EstadoCuenta } from '../../domain/enums/estado-cuenta';
import { CodigoRecuperacionInvalidoException } from '../../domain/exeption/codigo-recuperacion-invaliado.exeption';

@Injectable()
export class ActualizarContrasenaUseCase {
  constructor(
    private readonly recuperacionRepository: RecuperacionRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly recoveryCodeHasher: RecoveryCodeHasher,
  ) {}

  async execute(
    dto: ActualizacionContrasenaDtoRequest,
  ): Promise<ActualizacionContrasenaDtoResponse> {
    const restablecida =
      await this.recuperacionRepository.ejecutarRestablecimiento(
        dto.correoElectronico.trim().toLowerCase(),
        async (tx) => {
          const solicitud = tx.solicitud;
          if (
            tx.estadoCuenta !== EstadoCuenta.ACTIVA ||
            !solicitud?.esValida(tx.ahora)
          ) {
            return false;
          }

          if (
            !(await this.recoveryCodeHasher.compare(
              dto.codigo,
              solicitud.codigoHash,
            ))
          ) {
            await tx.registrarFallo(solicitud);
            return false;
          }

          const hash = await this.passwordHasher.hash(dto.nuevaContrasena);
          await tx.guardarRestablecimiento(solicitud, hash);
          return true;
        },
      );

    // El rechazo se lanza después del commit para conservar el intento fallido.
    if (!restablecida) throw new CodigoRecuperacionInvalidoException();

    return ActualizacionContrasenaDtoResponse.crear();
  }
}
