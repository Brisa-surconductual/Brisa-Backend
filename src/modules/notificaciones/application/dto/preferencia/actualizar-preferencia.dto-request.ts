import { IsBoolean } from 'class-validator';

/** Solo `activas`: el usuario sale siempre de la sesión (forbidNonWhitelisted rechaza el resto). */
export class ActualizarPreferenciaDtoRequest {
  @IsBoolean()
  activas!: boolean;
}
