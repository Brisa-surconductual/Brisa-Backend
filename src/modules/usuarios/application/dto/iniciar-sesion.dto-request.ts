import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class IniciarSesionDtoRequest {
  @IsEmail()
  correoElectronico!: string;

  @IsString()
  @IsNotEmpty()
  contrasena!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;
}
