import {
  Controller,
  Get,
  INestApplication,
  Param,
  Post,
  UseFilters,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { instalarFiltroGlobalDeBrisa } from '../../../../test/support/excepciones-http';
import { ErrorConversacionalFilter } from '../../../modules/chat/presentation/filters/error-conversacional.filter';
import { RegistroErroresConversacionalesRepository } from '../../../modules/chat/domain/repositories/registro-errores-conversacionales.repository';
import { casosExcepciones } from './casos-excepciones.fixture';

const idPeticion = '6605d3a9-50a4-47af-8c3a-461495887197';
const idSesion = '27ef1004-0337-40b0-9490-1886fe863d07';
const casos = new Map(casosExcepciones.map((caso) => [caso.nombre, caso]));

function errorDelCaso(nombre: string): Error {
  const caso = casos.get(nombre);
  if (!caso) throw new Error(`Caso de caracterización inexistente: ${nombre}`);
  return caso.error();
}

@Controller()
class ContratosDeErrorController {
  @Get('contratos-excepciones/:nombre')
  general(@Param('nombre') nombre: string): never {
    throw errorDelCaso(nombre);
  }

  @Post('chat/sesiones/:id_sesion/respuestas')
  @UseFilters(ErrorConversacionalFilter)
  respuestas(): never {
    throw errorDelCaso('respuesta-conversacional');
  }

  @Post('chat/errores-cliente')
  @UseFilters(ErrorConversacionalFilter)
  reportes(): never {
    throw errorDelCaso('limite-reportes');
  }
}

describe('Contratos HTTP de excepciones antes y después del refactor', () => {
  let app: INestApplication;
  const registrarBackend = jest.fn().mockResolvedValue(undefined);

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ContratosDeErrorController],
      providers: [
        {
          provide: RegistroErroresConversacionalesRepository,
          useValue: { registrarBackend },
        },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    instalarFiltroGlobalDeBrisa(app);
    await app.init();
  });

  afterAll(async () => app?.close());

  it.each(casosExcepciones.filter(({ ruta }) => !ruta))(
    'conserva la respuesta de $nombre',
    async ({ nombre }) => {
      const respuesta = await request(app.getHttpServer() as Server)
        .get('/contratos-excepciones/' + encodeURIComponent(nombre))
        .set('X-Request-Id', idPeticion);
      expect({
        status: respuesta.status,
        cuerpo: respuesta.text,
        solicitud: respuesta.get('X-Request-Id'),
        reintento: respuesta.get('Retry-After'),
      }).toMatchSnapshot();
    },
  );

  it.each(casosExcepciones.filter(({ ruta }) => ruta))(
    'conserva el contrato conversacional $nombre',
    async ({ nombre, ruta }) => {
      registrarBackend.mockClear();
      const respuesta = await request(app.getHttpServer() as Server)
        .post(ruta?.replace(':id_sesion', idSesion) ?? '/')
        .set('X-Request-Id', idPeticion);
      expect({
        status: respuesta.status,
        cuerpo: respuesta.text,
        solicitud: respuesta.get('X-Request-Id'),
        reintento: respuesta.get('Retry-After'),
        auditoria: registrarBackend.mock.calls,
      }).toMatchSnapshot(nombre);
    },
  );
});
