import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

export class VerificarRegistroDtoRequest {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  correoElectronico!: string;

  // Opcional para responder 422 CAPTCHA_INVALIDO y no el 400 de validación.
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;
}
