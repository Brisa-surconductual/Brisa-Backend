import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../shared/presentation/decorators/roles.decorator';
import { RolesGuard } from '../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../usuarios/domain/enums/rol.enum';
import { CsrfSessionGuard } from '../../../usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import { RegistroEntradaDiarioDtoRequest } from '../../application/dto/registro-entrada-diario.dto-request';
import { ConsultarConfiguracionDiarioUseCase } from '../../application/use-cases/consultar-configuracion-diario.use-case';
import { ConsultarGuiasDiarioUseCase } from '../../application/use-cases/consultar-guias-diario.use-case';
import { ConsultarEstadosEmocionalesUseCase } from '../../application/use-cases/consultar-estados-emocionales.use-case';
import { RegistrarEntradaDiarioUseCase } from '../../application/use-cases/registrar-entrada-diario.use-case';
import { RegistroDiarioFilter } from '../filters/registro-diario.filter';

@Controller('diario')
@Roles(Rol.ESTUDIANTE)
@UseGuards(SessionAuthGuard, RolesGuard)
@UseFilters(RegistroDiarioFilter)
export class RegistroDiarioController {
  constructor(
    private readonly consultarConfiguracion: ConsultarConfiguracionDiarioUseCase,
    private readonly consultarEstados: ConsultarEstadosEmocionalesUseCase,
    private readonly consultarGuias: ConsultarGuiasDiarioUseCase,
    private readonly registrarEntrada: RegistrarEntradaDiarioUseCase,
  ) {}

  @Get('configuracion')
  @Header('Cache-Control', 'no-store')
  configuracion(@Req() request: AuthenticatedSessionRequest) {
    return this.consultarConfiguracion.execute(
      request.autenticacion.sesion.id_usuario,
    );
  }

  @Get('catalogos/estados-emocionales')
  @Header('Cache-Control', 'no-store')
  catalogo(@Req() request: AuthenticatedSessionRequest) {
    return this.consultarEstados.execute(
      request.autenticacion.sesion.id_usuario,
    );
  }

  // RF-41: guías de escritura opcionales de la unidad temporal actual.
  @Get('guias')
  @Header('Cache-Control', 'no-store')
  guias(@Req() request: AuthenticatedSessionRequest) {
    return this.consultarGuias.execute(request.autenticacion.sesion.id_usuario);
  }

  @Post('entradas')
  @UseGuards(CsrfSessionGuard)
  @Header('Cache-Control', 'no-store')
  registrar(
    @Req() request: AuthenticatedSessionRequest,
    @Body() dto: RegistroEntradaDiarioDtoRequest,
  ) {
    return this.registrarEntrada.execute(
      request.autenticacion.sesion.id_usuario,
      {
        contenido_texto: dto.contenido_texto,
        codigo_estado: dto.codigo_estado,
        nivel_deseo_consumo: dto.nivel_deseo_consumo,
        deseo_no_seguro: dto.deseo_no_seguro,
        id_sugerencia: dto.id_sugerencia ?? null,
        conteo_cliente_palabras: dto.conteo_cliente_palabras ?? null,
      },
    );
  }
}
