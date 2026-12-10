import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
export type { TipoErrorDominio } from '../../../../shared/domain/exceptions';

export abstract class AdministrativoDomainException extends ExcepcionDominio {
  declare readonly codigo: string;
}
