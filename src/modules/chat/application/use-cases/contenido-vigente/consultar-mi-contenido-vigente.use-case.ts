import { ExcepcionDominio } from '../../../../../shared/domain/exceptions';
import { Injectable } from '@nestjs/common';
import { ContenidoVigenteChatRepository } from '../../../domain/repositories/contenido-vigente-chat.repository';
import { ContenidoVigenteChatDtoResponse } from '../../dto/contenido-vigente-chat.dto-response';
import { ConsultaContenidoVigenteChatException } from '../../exceptions/consulta-contenido-vigente-chat.exception';

/** Contenidos del cronograma vigentes para el usuario autenticado. */
@Injectable()
export class ConsultarMiContenidoVigenteUseCase {
  constructor(private readonly contenidos: ContenidoVigenteChatRepository) {}

  async execute(idUsuario: string): Promise<ContenidoVigenteChatDtoResponse[]> {
    try {
      return (await this.contenidos.listarPorUsuario(idUsuario)).map(
        (contenido) => ContenidoVigenteChatDtoResponse.crear(contenido),
      );
    } catch (error: unknown) {
      if (error instanceof ExcepcionDominio) throw error;
      throw new ConsultaContenidoVigenteChatException(error);
    }
  }
}
