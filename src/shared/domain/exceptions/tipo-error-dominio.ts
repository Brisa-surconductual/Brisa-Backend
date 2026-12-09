/** Categorías semánticas de error, independientes del transporte. */
export type TipoErrorDominio =
  | 'SOLICITUD_INVALIDA'
  | 'NO_AUTENTICADO'
  | 'PROHIBIDO'
  | 'NO_ENCONTRADO'
  | 'CONFLICTO'
  | 'NO_PROCESABLE'
  | 'LIMITE_EXCEDIDO'
  | 'FALLO_INTERNO'
  | 'NO_DISPONIBLE';
