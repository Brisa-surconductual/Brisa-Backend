import { ExcepcionDominio } from '../../../../shared/domain/exceptions';
export type { TipoErrorDominio } from '../../../../shared/domain/exceptions';

export abstract class DomainException extends ExcepcionDominio {}
