import { Injectable } from '@nestjs/common';
import { ModalidadConversacional } from '../../../domain/enums/modalidad-conversacional-enum';
import {
  CoberturaTransicionesIncompletaException,
  FlujoConversacionalNoEncontradoException,
  FlujoPersonalizadoArchivadoException,
  FlujoSosInvalidoException,
  GrafoInvalidoException,
  NodoCapturaPerfilInvalidoException,
} from '../../../domain/exceptions';
import { ArbolConversacional } from '../../../domain/entities/flujo/arbol-conversacional.entity';
import { FlujoConversacional } from '../../../domain/entities/flujo/flujo-conversacional.entity';
import { ArbolConversacionalRepository } from '../../../domain/repositories/arbol-conversacional.repository';
import { FlujoConversacionalDtoResponse } from '../../dto/arbol-conversacional.dto-response';
import { ejecutarSeguro } from '../../support/ejecutar-seguro';
import { UnidadFlujoService } from '../../services/unidad-flujo.service';
import { VariableNodoService } from '../../services/variable-nodo.service';

/**
 * RF-25 / RF-25C: publica un borrador cuya estructura sea válida (un nodo
 * inicial, un nodo final, sin huérfanos, callejones ni ciclos).
 * Archiva automáticamente el publicado anterior de la misma combinación de
 * perfil (personalizada) o de la misma unidad temporal (grupal); del SOS
 * (RF-43) solo puede haber un publicado.
 */
@Injectable()
export class PublicarFlujoUseCase {
  constructor(
    private readonly repository: ArbolConversacionalRepository,
    private readonly variables: VariableNodoService,
    private readonly unidades: UnidadFlujoService,
  ) {}

  execute(
    idFlujo: string,
    idActor: string,
  ): Promise<FlujoConversacionalDtoResponse> {
    return ejecutarSeguro(async () => {
      const arbol = await this.repository.obtenerArbol(idFlujo);
      if (arbol === null) throw new FlujoConversacionalNoEncontradoException();

      const esPersonalizado =
        arbol.flujo.modalidad === ModalidadConversacional.PERSONALIZADA;
      if (esPersonalizado && arbol.flujo.estaArchivado) {
        throw new FlujoPersonalizadoArchivadoException();
      }
      const ahora = new Date();
      const publicado = arbol.flujo.publicar(ahora);
      if (publicado.modalidad === ModalidadConversacional.SOS)
        this.validarRestriccionesSos(arbol);

      const diagnostico = arbol.diagnosticarEstructura();
      if (
        diagnostico.sin_nodo_inicial ||
        diagnostico.sin_nodo_final ||
        diagnostico.nodos_huerfanos.length > 0 ||
        diagnostico.nodos_sin_salida.length > 0 ||
        diagnostico.ciclos.length > 0
      ) {
        throw new GrafoInvalidoException(diagnostico);
      }

      // RF-30B: ningún nodo publicado captura una variable inexistente o deshabilitada.
      await this.variables.validarTodos(arbol.nodos);

      const cobertura = arbol.diagnosticarCobertura();
      if (cobertura.nodos_sin_cobertura.length > 0) {
        throw new CoberturaTransicionesIncompletaException(cobertura);
      }

      if (esPersonalizado) {
        const perfil = publicado.perfilClinico();
        const anterior = await this.repository.buscarPublicadoPersonalizado(
          perfil.tipoDependencia,
          perfil.tipoCraving,
        );
        await this.reemplazar(anterior, publicado, ahora, idActor);
      } else if (publicado.modalidad === ModalidadConversacional.GRUPAL) {
        const unidad = await this.unidades.validarPublicacion(arbol);
        // El perfil clínico se captura una sola vez, al empezar el programa.
        if (unidad.esPrimera) this.validarCapturaPerfil(arbol);
        const anterior = await this.repository.buscarPublicadoDeUnidad(
          unidad.idUnidadTemporal,
        );
        await this.reemplazar(anterior, publicado, ahora, idActor);
      } else {
        // La versión anterior se reemplaza en la misma operación: el botón
        // SOS no puede quedar sin flujo publicado.
        const anterior = await this.repository.buscarPublicadoUnico(
          ModalidadConversacional.SOS,
        );
        await this.reemplazar(anterior, publicado, ahora, idActor);
      }
      return FlujoConversacionalDtoResponse.crear(publicado);
    });
  }

  /** El anterior se archiva primero para respetar el índice de publicado único. */
  private reemplazar(
    anterior: FlujoConversacional | null,
    publicado: FlujoConversacional,
    ahora: Date,
    idActor: string,
  ): Promise<void> {
    return this.repository.guardarFlujos(
      anterior === null ? [publicado] : [anterior.archivar(ahora), publicado],
      idActor,
    );
  }

  /** RF-25 / RF-27B: el árbol grupal captura cada dimensión del perfil. */
  private validarCapturaPerfil(arbol: ArbolConversacional): void {
    const diagnostico = arbol.diagnosticarCapturaPerfil();
    if (
      diagnostico.dimensiones_ausentes.length > 0 ||
      diagnostico.dimensiones_duplicadas.length > 0 ||
      diagnostico.dimensiones_valores_invalidos.length > 0 ||
      diagnostico.dimensiones_valores_faltantes.length > 0
    )
      throw new NodoCapturaPerfilInvalidoException(diagnostico);
  }

  /** RF-43: nodos fijos, sin captura de perfil ni contenido del cronograma. */
  private validarRestriccionesSos(arbol: ArbolConversacional): void {
    const diagnostico = arbol.diagnosticarRestriccionesSos();
    if (
      diagnostico.nodos_con_captura_perfil.length > 0 ||
      diagnostico.nodos_con_contenido_cronograma.length > 0 ||
      diagnostico.nodo_inicial_invalido.length > 0
    )
      throw new FlujoSosInvalidoException(diagnostico);
  }
}
