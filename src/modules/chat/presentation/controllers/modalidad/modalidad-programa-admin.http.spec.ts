import { instalarFiltroGlobalDeBrisa } from '../../../../../../test/support/excepciones-http';
import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { RolesGuard } from '../../../../../shared/presentation/guards/role-guard';
import { Rol } from '../../../../usuarios/domain/enums/rol.enum';
import { CsrfSessionGuard } from '../../../../usuarios/presentation/guards/csrf-session.guard';
import { SessionAuthGuard } from '../../../../usuarios/presentation/guards/session-auth.guard';
import { SessionScopeGuard } from '../../../../usuarios/presentation/guards/session-scope.guard';
import { ConsultarElegibilidadModalidadUseCase } from '../../../application/use-cases/modalidad/consultar-elegibilidad-modalidad.use-case';
import { HabilitarModalidadPersonalizadaUseCase } from '../../../application/use-cases/modalidad/habilitar-modalidad-personalizada.use-case';
import { ModalidadProgramaController } from './modalidad-programa.controller';

describe('RF-25B - GET /chat/admin/modalidad/elegibilidad (HTTP)', () => {
  const ruta = '/chat/admin/modalidad/elegibilidad';
  const execute = jest.fn();

  let app: INestApplication<App>;
  let rolActual: Rol = Rol.ADMINISTRATIVO;

  const autenticar = jest.fn((context: ExecutionContext) => {
    const solicitud = context.switchToHttp().getRequest<{
      autenticacion?: {
        usuario: { rol: Rol };
      };
    }>();

    solicitud.autenticacion = {
      usuario: { rol: rolActual },
    };

    return true;
  });

  const autorizarAlcance = jest.fn(() => true);

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ModalidadProgramaController],
      providers: [
        {
          provide: ConsultarElegibilidadModalidadUseCase,
          useValue: { execute },
        },
        { provide: HabilitarModalidadPersonalizadaUseCase, useValue: {} },
        RolesGuard,
      ],
    })
      .overrideGuard(SessionAuthGuard)
      .useValue({ canActivate: autenticar })
      .overrideGuard(CsrfSessionGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(SessionScopeGuard)
      .useValue({ canActivate: autorizarAlcance })
      .compile();

    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  beforeEach(() => {
    execute.mockReset();

    rolActual = Rol.ADMINISTRATIVO;

    autenticar.mockReset();
    autenticar.mockImplementation((context: ExecutionContext) => {
      const solicitud = context.switchToHttp().getRequest<{
        autenticacion?: {
          usuario: { rol: Rol };
        };
      }>();

      solicitud.autenticacion = {
        usuario: { rol: rolActual },
      };

      return true;
    });

    autorizarAlcance.mockReset();
    autorizarAlcance.mockReturnValue(true);
  });

  afterAll(async () => {
    await app.close();
  });

  it('responde 200 para un administrador autorizado', async () => {
    execute.mockResolvedValue({
      modalidad_actual: 'GRUPAL',
      total_usuarios_activos: 3,
      con_perfil_completo: 3,
      sin_perfil_completo: 0,
      elegible: true,
    });

    await request(app.getHttpServer())
      .get(ruta)
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect({
        modalidad_actual: 'GRUPAL',
        total_usuarios_activos: 3,
        con_perfil_completo: 3,
        sin_perfil_completo: 0,
        elegible: true,
      });

    expect(execute).toHaveBeenCalledWith();
  });

  it('responde 401 cuando falla la autenticacion', async () => {
    autenticar.mockImplementationOnce(() => {
      throw new UnauthorizedException();
    });

    await request(app.getHttpServer()).get(ruta).expect(401);

    expect(execute).not.toHaveBeenCalled();
  });

  it('responde 403 cuando el alcance es insuficiente', async () => {
    autorizarAlcance.mockReturnValue(false);

    await request(app.getHttpServer()).get(ruta).expect(403);

    expect(execute).not.toHaveBeenCalled();
  });

  it('responde 403 cuando un estudiante intenta consultar', async () => {
    rolActual = Rol.ESTUDIANTE;

    await request(app.getHttpServer()).get(ruta).expect(403);

    expect(execute).not.toHaveBeenCalled();
  });
});
