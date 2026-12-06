import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { RegistrarFeedbackDemoDtoRequest } from '../application/registrar-feedback-demo.dto-request';
import { RegistrarFeedbackDemoUseCase } from '../application/registrar-feedback-demo.use-case';
import { DemoFeedbackHabilitadoGuard } from './demo-feedback-habilitado.guard';

// Sin sesión: lo usan también pantallas públicas (registro, login).
@Controller('demo-feedback')
@UseGuards(DemoFeedbackHabilitadoGuard)
export class DemoFeedbackController {
  constructor(private readonly registrar: RegistrarFeedbackDemoUseCase) {}

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  crear(@Body() dto: RegistrarFeedbackDemoDtoRequest) {
    return this.registrar.execute(dto);
  }
}
