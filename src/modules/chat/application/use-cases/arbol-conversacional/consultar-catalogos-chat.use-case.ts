import { Injectable } from '@nestjs/common';
import { ArbolConversacionalRepository } from '../../../domain/repositories/arbol-conversacional.repository';
import { UnidadesTemporalesChatPort } from '../../../../cronograma/application/ports/unidades-temporales-chat.port';
import { CatalogosChatDtoResponse } from '../../dto/chat-admin.dto-response';
import { ejecutarSeguro } from '../../support/ejecutar-seguro';

/**
 * RF-25: catálogos necesarios para armar un árbol (tipos de nodo y entrada,
 * contenido programado, enums). No hay catálogo de reglas: cada transición
 * define la suya. Con una unidad temporal, los contenidos son solo los que sus
 * nodos pueden usar.
 */
@Injectable()
export class ConsultarCatalogosChatUseCase {
  constructor(
    private readonly repository: ArbolConversacionalRepository,
    private readonly unidades: UnidadesTemporalesChatPort,
  ) {}

  execute(idUnidadTemporal?: string): Promise<CatalogosChatDtoResponse> {
    return ejecutarSeguro(async () => {
      const [tiposNodo, tiposEntrada, contenidosCronograma, contenidos] =
        await Promise.all([
          this.repository.listarTiposNodo(),
          this.repository.listarTiposEntrada(),
          this.repository.listarContenidosCronograma(),
          this.repository.listarContenidosConProgramaciones(),
        ]);
      const permitidos =
        idUnidadTemporal === undefined
          ? null
          : await this.unidades.contenidosDelChat(idUnidadTemporal);
      return CatalogosChatDtoResponse.crear(
        tiposNodo,
        tiposEntrada,
        contenidosCronograma.filter(
          (item) =>
            permitidos === null ||
            (item.idUnidadTemporal === idUnidadTemporal &&
              permitidos.has(item.idContenido)),
        ),
        contenidos.filter(
          (item) => permitidos === null || permitidos.has(item.idContenido),
        ),
      );
    });
  }
}
