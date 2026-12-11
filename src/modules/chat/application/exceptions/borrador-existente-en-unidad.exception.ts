import { DomainException } from '../../domain/exceptions/domain.exception';

/**
 * Una unidad temporal tiene a lo sumo un flujo en borrador. `id_flujo` es el
 * borrador que ya existe, para ofrecer abrirlo; es `null` si se detectó al
 * guardar (otra persona lo creó al mismo tiempo) y no se pudo identificar.
 */
export class BorradorExistenteEnUnidadException extends DomainException {
  readonly tipo = 'CONFLICTO';

  constructor(idFlujo: string | null) {
    super(
      'Esta unidad temporal ya tiene un flujo en borrador. Ábrelo o archívalo antes de crear otro.',
      'BORRADOR_EXISTENTE_EN_UNIDAD',
      { id_flujo: idFlujo },
    );
  }
}
