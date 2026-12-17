import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { instalarFiltroGlobalDeBrisa } from '../../../../../../test/support/excepciones-http';
import { RolesGuard } from '../../../../../shared/presentation/guards/role-guard';
import { SessionTokenHasher } from '../../../../usuarios/application/ports/session-token-hasher';
import { SessionAuthGuard } from '../../../../usuarios/presentation/guards/session-auth.guard';
import { CrearFlujoSinPerfilService } from '../../../application/services/crear-flujo-sin-perfil.service';
import { VariableNodoService } from '../../../application/services/variable-nodo.service';
import {
  ids,
  repositorioSimulado,
} from '../../../application/support/testing/arbol-fixtures';
import { ArchivarFlujoUseCase } from '../../../application/use-cases/arbol-conversacional/archivar-flujo.use-case';
import { ClonarVersionFlujoUseCase } from '../../../application/use-cases/arbol-conversacional/clonar-version-flujo.use-case';
import { ConsultarArbolConversacionalUseCase } from '../../../application/use-cases/arbol-conversacional/consultar-arbol-conversacional.use-case';
import { CrearFlujoConversacionalUseCase } from '../../../application/use-cases/arbol-conversacional/crear-flujo-conversacional.use-case';
import { CrearFlujoSosUseCase } from '../../../application/use-cases/arbol-conversacional/crear-flujo-sos.use-case';
import { ListarFlujosUseCase } from '../../../application/use-cases/arbol-conversacional/listar-flujos.use-case';
import { PublicarFlujoUseCase } from '../../../application/use-cases/arbol-conversacional/publicar-flujo.use-case';
import { ValidarArbolConversacionalUseCase } from '../../../application/use-cases/arbol-conversacional/validar-arbol-conversacional.use-case';
import { ArbolConversacionalRepository } from '../../../domain/repositories/arbol-conversacional.repository';
import { FlujosConversacionalesController } from './flujos-conversacionales.controller';

describe('RF-43 POST /chat/admin/flujos-sos (HTTP)', () => {
  const repository = repositorioSimulado();
  let app: INestApplication<App>;

  const autenticar = (c: ExecutionContext) => {
    c.switchToHttp().getRequest<{ autenticacion?: unknown }>().autenticacion = {
      usuario: { id_usuario: ids.actor, rol: 'ADMINISTRATIVO' },
      sesion: { alcance_sesion: 'COMPLETA', csrf_token_hash: 'hash-local' },
    };
    return true;
  };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [FlujosConversacionalesController],
      providers: [
        CrearFlujoSosUseCase,
        CrearFlujoSinPerfilService,
        RolesGuard,
        { provide: ArbolConversacionalRepository, useValue: repository },
        { provide: VariableNodoService, useValue: { validar: jest.fn() } },
        ...[
          CrearFlujoConversacionalUseCase,
          ListarFlujosUseCase,
          ConsultarArbolConversacionalUseCase,
          ValidarArbolConversacionalUseCase,
          PublicarFlujoUseCase,
          ArchivarFlujoUseCase,
          ClonarVersionFlujoUseCase,
        ].map((provide) => ({ provide, useValue: {} })),
        {
          provide: SessionTokenHasher,
          useValue: { compare: (t: string) => t === 'csrf-local' },
        },
      ],
    })
      .overrideGuard(SessionAuthGuard)
      .useValue({ canActivate: autenticar })
      .compile();
    app = modulo.createNestApplication();
    instalarFiltroGlobalDeBrisa(app);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(() => app?.close());

  it('201 con el borrador, sin exponer el nodo inicial', async () => {
    repository.listarTiposNodo.mockResolvedValue([
      { idTipoNodo: ids.tipo, nombre: 'MENSAJE' },
    ]);
    repository.obtenerUltimaVersionSinPerfil.mockResolvedValue(1);

    const r = await request(app.getHttpServer())
      .post('/chat/admin/flujos-sos')
      .set('X-CSRF-Token', 'csrf-local')
      .send({ nombre: 'Protocolo SOS' })
      .expect(201);

    const [flujo] = repository.guardarFlujo.mock.calls[0];
    expect(r.body as unknown).toEqual({
      data: {
        id_flujo: flujo.idFlujo,
        nombre: 'Protocolo SOS',
        modalidad: 'SOS',
        estado: 'BORRADOR',
        version: 2,
        tipo_dependencia: null,
        tipo_craving: null,
        id_unidad_temporal: null,
        creado_por: ids.actor,
        fecha_creacion: flujo.fechaCreacion.toISOString(),
        fecha_publicacion: null,
        fecha_archivado: null,
      },
    });
  });
});
