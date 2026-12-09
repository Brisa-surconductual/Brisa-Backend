import { ReglaOperacionChatException } from '../../exceptions/errores-operacion-chat';
import { Injectable } from '@nestjs/common';
import { FlujoConversacional } from '../../../domain/entities/flujo/flujo-conversacional.entity';
import { ModalidadConversacional } from '../../../domain/enums/modalidad-conversacional-enum';
import { ArbolConversacionalRepository } from '../../../domain/repositories/arbol-conversacional.repository';
import { FlujoConversacionalDtoResponse } from '../../dto/arbol-conversacional.dto-response';
import { CrearFlujoConversacionalDtoRequest } from '../../dto/chat-admin.dto-request';
import { ejecutarSeguro } from '../../support/ejecutar-seguro';
import { CrearFlujoSinPerfilService } from '../../services/crear-flujo-sin-perfil.service';
import { UnidadFlujoService } from '../../services/unidad-flujo.service';
import {
  ModalidadSosRutaPropiaException,
  UnidadSoloGrupalException,
} from '../../../domain/exceptions';

/**
 * RF-25 / RF-25C: crea un flujo en borrador. El grupal recibe la siguiente
 * versión de su unidad temporal (1 si no indica unidad); el
 * personalizado recibe la siguiente versión de su combinación de perfil clínico.
 * El SOS (RF-43) se crea con CrearFlujoSosUseCase.
 */
@Injectable()
export class CrearFlujoConversacionalUseCase {
  constructor(
    private readonly repository: ArbolConversacionalRepository,
    private readonly sinPerfil: CrearFlujoSinPerfilService,
    private readonly unidades: UnidadFlujoService,
  ) {}

  execute(
    dto: CrearFlujoConversacionalDtoRequest,
    idActor: string,
  ): Promise<FlujoConversacionalDtoResponse> {
    return ejecutarSeguro(async () => {
      const nombre = dto.nombre.trim();

      // RF-43: el flujo SOS tiene su propia ruta (POST /chat/admin/flujos-sos).
      if (dto.modalidad === ModalidadConversacional.SOS)
        throw new ModalidadSosRutaPropiaException();

      if (dto.modalidad === ModalidadConversacional.GRUPAL) {
        if (dto.tipo_dependencia != null || dto.tipo_craving != null) {
          throw new ReglaOperacionChatException(
            'SOLICITUD_INVALIDA',
            'El perfil clínico solo aplica a la modalidad PERSONALIZADA.',
            'PERFIL_INCOMPATIBLE_CON_MODALIDAD',
          );
        }
        const idUnidad = dto.id_unidad_temporal ?? null;
        let version = 1;
        if (idUnidad !== null) {
          await this.unidades.obtener(idUnidad);
          version =
            (await this.repository.obtenerUltimaVersionDeUnidad(idUnidad)) + 1;
        }
        return this.sinPerfil.crear(
          ModalidadConversacional.GRUPAL,
          nombre,
          version,
          idActor,
          idUnidad,
        );
      }
      if (dto.id_unidad_temporal != null) throw new UnidadSoloGrupalException();

      FlujoConversacional.validarPerfil(dto.tipo_dependencia, dto.tipo_craving);
      const version =
        (await this.repository.obtenerUltimaVersionPersonalizada(
          dto.tipo_dependencia!,
          dto.tipo_craving!,
        )) + 1;
      const personalizado = FlujoConversacional.crearPersonalizado(
        nombre,
        dto.tipo_dependencia!,
        dto.tipo_craving!,
        version,
        idActor,
      );
      await this.repository.guardarFlujo(personalizado, idActor);
      return FlujoConversacionalDtoResponse.crear(personalizado);
    });
  }
}
