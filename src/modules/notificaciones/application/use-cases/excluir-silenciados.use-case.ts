import { Injectable } from '@nestjs/common';
import { SilencioNotificacionesRepository } from '../../domain/repositories/silencio-notificaciones.repository';

/** Los generadores programados filtran sus candidatos antes de generar historial. */
@Injectable()
export class ExcluirSilenciadosUseCase {
  constructor(private readonly silencio: SilencioNotificacionesRepository) {}

  async execute(idsUsuario: string[]): Promise<string[]> {
    const silenciados = await this.silencio.silenciados(idsUsuario);
    return idsUsuario.filter((id) => !silenciados.has(id.toLowerCase()));
  }
}
