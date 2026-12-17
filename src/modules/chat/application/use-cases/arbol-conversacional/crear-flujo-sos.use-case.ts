import { Injectable } from '@nestjs/common';
import { NodoConversacional } from '../../../domain/entities/flujo/nodo-conversacional.entity';
import { ModalidadConversacional } from '../../../domain/enums/modalidad-conversacional-enum';
import { TipoNodoNoEncontradoException } from '../../../domain/exceptions';
import { contenidoNodoInicialSos } from '../../../domain/policies/nodo-inicial-sos.policy';
import { ArbolConversacionalRepository } from '../../../domain/repositories/arbol-conversacional.repository';
import { FlujoConversacionalDtoResponse } from '../../dto/arbol-conversacional.dto-response';
import { CrearFlujoSosDtoRequest } from '../../dto/sos/crear-flujo-sos.dto-request';
import { CrearFlujoSinPerfilService } from '../../services/crear-flujo-sin-perfil.service';
import { VariableNodoService } from '../../services/variable-nodo.service';
import { ejecutarSeguro } from '../../support/ejecutar-seguro';

/**
 * RF-43: crea un borrador del flujo SOS con su nodo inicial (la pregunta del
 * deseo de vapear) ya puesto.
 * Recibe la siguiente versión SOS para poder preparar una versión nueva sin
 * clonar. Nodos, transiciones, publicación, clonación y archivado usan las
 * rutas de HU-03 / HU-05.
 */
@Injectable()
export class CrearFlujoSosUseCase {
  constructor(
    private readonly repository: ArbolConversacionalRepository,
    private readonly sinPerfil: CrearFlujoSinPerfilService,
    private readonly variables: VariableNodoService,
  ) {}

  execute(
    dto: CrearFlujoSosDtoRequest,
    idActor: string,
  ): Promise<FlujoConversacionalDtoResponse> {
    return ejecutarSeguro(async () => {
      const version =
        (await this.repository.obtenerUltimaVersionSinPerfil(
          ModalidadConversacional.SOS,
        )) + 1;
      return this.sinPerfil.crear(
        ModalidadConversacional.SOS,
        dto.nombre,
        version,
        idActor,
        null,
        (idFlujo) => this.nodoInicial(idFlujo, idActor),
      );
    });
  }

  private async nodoInicial(
    idFlujo: string,
    idActor: string,
  ): Promise<NodoConversacional> {
    const tipo = (await this.repository.listarTiposNodo()).find(
      ({ nombre }) => nombre === 'MENSAJE',
    );
    if (tipo === undefined) throw new TipoNodoNoEncontradoException();

    const nodo = NodoConversacional.crear(
      idFlujo,
      tipo,
      contenidoNodoInicialSos(),
      true,
      1,
      null,
      idActor,
    );
    await this.variables.validar(nodo);
    return nodo;
  }
}
