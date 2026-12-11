import { Type } from 'class-transformer';
import {
  IsDefined,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { LONGITUD_MAXIMA_ENDPOINT } from '../../domain/policies/endpoint-push.policy';

/** Claves de cifrado de PushSubscription.toJSON(). */
export class ClavesSuscripcionDtoRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  p256dh!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  auth!: string;
}

/** Cuerpo de PushSubscription.toJSON() más el endpoint que reemplaza. */
export class RegistrarSuscripcionDtoRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(LONGITUD_MAXIMA_ENDPOINT)
  endpoint!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => ClavesSuscripcionDtoRequest)
  keys!: ClavesSuscripcionDtoRequest;

  @IsOptional()
  @IsString()
  @MaxLength(LONGITUD_MAXIMA_ENDPOINT)
  endpoint_anterior?: string;

  /** PushSubscription.toJSON() incluye este campo; se acepta y se ignora. */
  @IsOptional()
  expirationTime?: number | null;
}

export class EndpointSuscripcionDtoRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(LONGITUD_MAXIMA_ENDPOINT)
  endpoint!: string;
}
