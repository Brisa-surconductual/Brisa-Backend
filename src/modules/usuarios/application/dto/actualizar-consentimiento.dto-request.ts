import { IsUUID } from 'class-validator';

export class ActualizacionConsentimientoDtoRequest {

  @IsUUID()
  idConsentimeinto!: string;

  @IsUUID()
  idUsuario!: string;
}
