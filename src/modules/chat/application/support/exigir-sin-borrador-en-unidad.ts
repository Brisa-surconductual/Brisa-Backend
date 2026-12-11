import { ArbolConversacionalRepository } from '../../domain/repositories/arbol-conversacional.repository';
import { BorradorExistenteEnUnidadException } from '../exceptions/borrador-existente-en-unidad.exception';

/**
 * Una unidad temporal tiene a lo sumo un borrador: antes de crear otro (nuevo
 * o como versión de uno publicado) se ofrece abrir el que ya existe. El índice
 * `uq_flujo_borrador_unidad` cubre dos creaciones simultáneas.
 */
export async function exigirSinBorradorEnUnidad(
  repository: ArbolConversacionalRepository,
  idUnidadTemporal: string,
): Promise<void> {
  const borrador = await repository.buscarBorradorDeUnidad(idUnidadTemporal);
  if (borrador !== null)
    throw new BorradorExistenteEnUnidadException(borrador.idFlujo);
}
