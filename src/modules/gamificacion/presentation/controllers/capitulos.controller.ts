import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ActualizarCapituloUseCase } from '../../application/use-cases/capitulo/actualizar-capitulo.use-case';
import { CrearCapituloUseCase } from '../../application/use-cases/capitulo/crear-capitulo.use-case';
import { EliminarCapituloUseCase } from '../../application/use-cases/capitulo/eliminar-capitulo.use-case';
import { ListarCapitulosUseCase } from '../../application/use-cases/capitulo/listar-capitulos.use-case';
import { ReordenarFaseUseCase } from '../../application/use-cases/capitulo/reordenar-fase.use-case';
import { FaseNarrativa } from '../../domain/enums/fase-narrativa.enum';
import { AccesoGestionNarrativa } from '../decorators/acceso-gestion-narrativa.decorator';
import {
  ActualizarCapituloDtoRequest,
  CrearCapituloDtoRequest,
  ReordenarFaseDtoRequest,
} from './capitulos.dto-request';

/** RF-105: estructura de la historia (fases fijas y capítulos en orden). */
// `admin/narrativa/capitulos` ya es la fachada de contenido de M-08 (RF-139).
@Controller('admin/narrativa/estructura')
@AccesoGestionNarrativa()
export class CapitulosController {
  constructor(
    private readonly crear: CrearCapituloUseCase,
    private readonly listar: ListarCapitulosUseCase,
    private readonly actualizar: ActualizarCapituloUseCase,
    private readonly eliminar: EliminarCapituloUseCase,
    private readonly reordenar: ReordenarFaseUseCase,
  ) {}

  @Get('capitulos')
  @Header('Cache-Control', 'no-store')
  consultar() {
    return this.listar.execute();
  }

  @Post('capitulos')
  nuevo(@Body() cuerpo: CrearCapituloDtoRequest) {
    return this.crear.execute({
      fase: cuerpo.id_fase,
      ordenCapitulo: cuerpo.orden_capitulo,
    });
  }

  @Patch('capitulos/:id')
  cambiar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() cuerpo: ActualizarCapituloDtoRequest,
  ) {
    if (cuerpo.id_fase === undefined && cuerpo.orden_capitulo === undefined) {
      throw new BadRequestException('No se envió ningún cambio.');
    }
    return this.actualizar.execute(id, {
      fase: cuerpo.id_fase,
      ordenCapitulo: cuerpo.orden_capitulo,
    });
  }

  @Delete('capitulos/:id')
  @HttpCode(204)
  borrar(@Param('id', ParseUUIDPipe) id: string) {
    return this.eliminar.execute(id);
  }

  @Put('fases/:idFase/orden')
  ordenar(
    @Param(
      'idFase',
      new ParseEnumPipe(FaseNarrativa, {
        exceptionFactory: () =>
          new BadRequestException(
            'La fase indicada no es válida. Valores permitidos: INICIO, DESARROLLO, CIERRE.',
          ),
      }),
    )
    fase: FaseNarrativa,
    @Body() cuerpo: ReordenarFaseDtoRequest,
  ) {
    return this.reordenar.execute(fase, cuerpo.capitulos);
  }
}
