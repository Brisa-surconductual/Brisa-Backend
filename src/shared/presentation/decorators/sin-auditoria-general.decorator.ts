import { SetMetadata } from '@nestjs/common';

export const SIN_AUDITORIA_GENERAL = 'sin_auditoria_general';

/**
 * Excluye un controlador o un handler de la auditoría general de escrituras
 * (RF-123). Se usa cuando la acción ya se audita con detalle en su caso de
 * uso o cuando la escritura es técnica y no una acción de usuario.
 */
export const SinAuditoriaGeneral = () =>
  SetMetadata(SIN_AUDITORIA_GENERAL, true);
