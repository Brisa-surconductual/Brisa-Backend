import { IsIn } from 'class-validator';
import { ModalidadAccesoIndividual } from '../../../domain/enums/modalidad-acceso-individual.enum';

export class CambiarModalidadAccesoDtoRequest {
  @IsIn(Object.values(ModalidadAccesoIndividual))
  modalidad!: ModalidadAccesoIndividual;
}
