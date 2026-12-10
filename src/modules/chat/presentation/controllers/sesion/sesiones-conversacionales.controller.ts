import { UseFilters } from '@nestjs/common';
import { ErrorConversacionalFilter } from '../../filters/error-conversacional.filter';
import {
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { CsrfSessionGuard } from '../../../../usuarios/presentation/guards/csrf-session.guard';
import { InicioSesionConversacionalDtoResponse } from '../../../application/dto/sesion-conversacional.dto-response';
import { IniciarOReanudarSesionUseCase } from '../../../application/use-cases/sesion/iniciar-o-reanudar-sesion.use-case';
import { AccesoEstudiante } from '../../decorators/acceso.decorators';
import { IdUsuarioSesion } from '../../decorators/id-usuario-sesion.decorator';
import { EstadoSesionIniciadaInterceptor } from '../../interceptors/estado-http.interceptors';
import { RespuestaHttp } from '../../interceptors/respuesta-http.interceptor';

/** RF-24 / RF-32: inicialización y recuperación de la sesión del estudiante. */
@Controller('/chat/sesiones')
@UseFilters(ErrorConversacionalFilter)
@AccesoEstudiante()
export class SesionesConversacionalesController {
  constructor(
    private readonly iniciarOReanudar: IniciarOReanudarSesionUseCase,
  ) {}

  @Post('/iniciar')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  @UseGuards(CsrfSessionGuard)
  @UseInterceptors(EstadoSesionIniciadaInterceptor)
  @RespuestaHttp({ envolver: true })
  iniciar(
    @IdUsuarioSesion() idUsuario: string,
  ): Promise<InicioSesionConversacionalDtoResponse> {
    return this.iniciarOReanudar.execute(idUsuario);
  }
}
