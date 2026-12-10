import { instalarFiltroGlobalDeBrisa } from '../../../../../test/support/excepciones-http';
import {
  type ExecutionContext,
  type INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Prisma } from '@prisma/client';
import type { Server } from 'node:http';
import request from 'supertest';
import { SessionAuthGuard } from '../../../usuarios/presentation/guards/session-auth.guard';
import type { AuthenticatedSessionRequest } from '../../../usuarios/presentation/http/authenticated-session-request';
import {
  BitacoraRepository,
  ColaAuditoriaPort,
} from '../../application/ports/auditoria.port';
import { AuditoriaService } from '../../application/services/auditoria.service';
import { ConsultarDiarioAdministrativoUseCase } from '../../application/use-cases/consultar-diario-administrativo.use-case';
import type { RegistroAuditoria } from '../../domain/entities/auditoria/registro-auditoria.entity';
import {
  type ConsultaEntradasDiario,
  DiarioAdministrativoRepository,
  type EntradaDiarioAdministrativo,
} from '../../domain/repositories/diario-administrativo.repository';
import { DiarioAdministrativoGuard } from '../guards/diario-administrativo.guard';
import { DiarioAdministrativoController } from './diario-administrativo.controller';

/*
 * RF-48 y RF-52 por HTTP, sin PostgreSQL: guarda, ValidationPipe, filtro,
 * caso de uso y AuditoriaService reales; bitácora y repositorio simulados.
 */

const CODIGO = 'P-1A2B3C4D';
const PARTICIPANTE = '6b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const ACTOR = '0aa349a2-dbea-4d21-b29b-d0bd018ce675';
const RUTA = `/admin/participantes/${CODIGO}/diario`;
const tx = { marca: 'tx' } as unknown as Prisma.TransactionClient;

const INVALIDA = {
  status: 400,
  codigo: 'PARAMETRO_INVALIDO',
  mensaje: 'Los parámetros de la consulta del diario no son válidos.',
};
const NO_DISPONIBLE = {
  status: 404,
  codigo: 'PARTICIPANTE_NO_DISPONIBLE',
  mensaje: 'El participante no está disponible.',
};
const DENEGADO = {
  status: 403,
  codigo: 'ACCESO_DENEGADO',
  mensaje: 'No tiene permiso para consultar esta información.',
};

function entrada(
  id: string,
  fecha: string,
  codigoEstado = 'ANSIOSO',
): EntradaDiarioAdministrativo {
  return {
    id_entrada: id,
    estado_emocional: 'Ansioso',
    codigo_estado: codigoEstado,
    nivel_deseo_consumo: 3,
    deseo_no_seguro: false,
    fecha_hora_registro: fecha,
    contenido_texto: 'Texto de la entrada',
    conteo_palabras: 4,
  };
}

/** Orden de las operaciones que tocan la bitácora y el diario. */
let pasos: string[];
const insertar = jest.fn<
  Promise<void>,
  [Prisma.TransactionClient, RegistroAuditoria, boolean]
>();
const enTransaccion = jest.fn<
  Promise<unknown>,
  [
    (t: Prisma.TransactionClient) => Promise<unknown>,
    Prisma.TransactionIsolationLevel?,
  ]
>((operacion) => operacion(tx));
const existeEstado = jest.fn<Promise<boolean>, [unknown, string]>();
const buscarParticipante = jest.fn<
  Promise<{ idParticipante: string; consentimientoVigente: boolean } | null>,
  [unknown, string]
>();
const listar = jest.fn<
  Promise<{ items: EntradaDiarioAdministrativo[]; total: number }>,
  [unknown, string, ConsultaEntradasDiario]
>();

function autenticar(ctx: ExecutionContext): boolean {
  const req = ctx.switchToHttp().getRequest<AuthenticatedSessionRequest>();
  const rol = req.header('x-prueba-rol');
  if (!rol) throw new UnauthorizedException();
  req.autenticacion = {
    usuario: { id_usuario: ACTOR, rol },
    sesion: {
      id_sesion: ACTOR,
      alcance_sesion: req.header('x-prueba-alcance') ?? 'COMPLETA',
    },
  } as AuthenticatedSessionRequest['autenticacion'];
  return true;
}

jest.setTimeout(60_000);

describe('GET /admin/participantes/:codigo_participante/diario (RF-48, RF-52)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer() as Server);
  const como = (rol = 'ADMINISTRATIVO', query = '', alcance = 'COMPLETA') =>
    http()
      .get(RUTA + query)
      .set('x-prueba-rol', rol)
      .set('x-prueba-alcance', alcance);
  const registros = () => insertar.mock.calls.map(([, registro]) => registro);

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [DiarioAdministrativoController],
      providers: [
        ConsultarDiarioAdministrativoUseCase,
        DiarioAdministrativoGuard,
        AuditoriaService,
        {
          provide: BitacoraRepository,
          useValue: { enTransaccion, insertar },
        },
        { provide: ColaAuditoriaPort, useValue: {} },
        {
          provide: DiarioAdministrativoRepository,
          useValue: { existeEstado, buscarParticipante, listar },
        },
      ],
    })
      .overrideGuard(SessionAuthGuard)
      .useValue({ canActivate: autenticar })
      .compile();
    app = modulo.createNestApplication({ logger: false });
    instalarFiltroGlobalDeBrisa(app);
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    pasos = [];
    insertar.mockImplementation((_tx, registro) => {
      pasos.push('auditoria:' + registro.estado_accion);
      return Promise.resolve();
    });
    existeEstado.mockImplementation((_tx, codigo) => {
      pasos.push('catalogo');
      return Promise.resolve(['ANSIOSO', 'NEUTRO', 'TRISTE'].includes(codigo));
    });
    buscarParticipante.mockImplementation(() => {
      pasos.push('participante');
      return Promise.resolve({
        idParticipante: PARTICIPANTE,
        consentimientoVigente: true,
      });
    });
    listar.mockImplementation(() => {
      pasos.push('lectura');
      return Promise.resolve({
        items: [
          entrada(
            'b0000000-0000-4000-8000-000000000002',
            '2026-12-07T15:00:00.000Z',
          ),
          entrada(
            'a0000000-0000-4000-8000-000000000001',
            '2026-12-07T15:00:00.000Z',
          ),
        ],
        total: 7,
      });
    });
  });

  describe('autorización', () => {
    it.each(['ADMINISTRATIVO', 'COORDINADOR_PSI'])(
      'autoriza %s con sesión completa',
      async (rol) => {
        await como(rol).expect(200);
        expect(listar).toHaveBeenCalledTimes(1);
        expect(registros()).toEqual([
          expect.objectContaining({
            idUsuario: ACTOR,
            accion: 'CONSULTA_DIARIO',
            estado_accion: 'EXITOSA',
            id_participante: PARTICIPANTE,
          }),
        ]);
      },
    );

    it.each([
      ['ESTUDIANTE', 'COMPLETA'],
      ['ADMINISTRATIVO', 'LIMITADA'],
      ['COORDINADOR_PSI', 'LIMITADA'],
    ])(
      'deniega %s con sesión %s con 403 y audita el intento',
      async (rol, alcance) => {
        // Aun con una query inválida, la guarda responde antes que la validación.
        await como(rol, '?limit=invalido', alcance).expect(403, DENEGADO);
        expect(buscarParticipante).not.toHaveBeenCalled();
        expect(listar).not.toHaveBeenCalled();
        expect(registros()).toEqual([
          expect.objectContaining({
            accion: 'CONSULTA_DIARIO',
            estado_accion: 'DENEGADA',
            detalle: { motivo: 'ACCESO_DENEGADO', codigo_participante: CODIGO },
          }),
        ]);
      },
    );

    it('sin sesión responde 401 sin auditar ni consultar', async () => {
      await http().get(RUTA).expect(401);
      expect(insertar).not.toHaveBeenCalled();
      expect(buscarParticipante).not.toHaveBeenCalled();
    });
  });

  describe('filtros y paginación', () => {
    it('sin filtros conserva el comportamiento anterior', async () => {
      const respuesta = await como().expect(200);
      expect(respuesta.headers['cache-control']).toBe('no-store');
      expect(listar).toHaveBeenCalledWith(tx, CODIGO, {
        offset: 0,
        limit: 20,
        fecha_inicio: null,
        fecha_fin: null,
        codigo_estado: null,
      });
      expect(existeEstado).not.toHaveBeenCalled();
      expect(respuesta.body).toEqual({
        codigo_participante: CODIGO,
        items: [
          entrada(
            'b0000000-0000-4000-8000-000000000002',
            '2026-12-07T15:00:00.000Z',
          ),
          entrada(
            'a0000000-0000-4000-8000-000000000001',
            '2026-12-07T15:00:00.000Z',
          ),
        ],
        total: 7,
        offset: 0,
        limit: 20,
      });
    });

    it.each([
      [
        'solo fecha inicial',
        '?fecha_inicio=2026-12-01',
        { fecha_inicio: '2026-12-01', fecha_fin: null, codigo_estado: null },
      ],
      [
        'solo fecha final',
        '?fecha_fin=2026-12-07',
        { fecha_inicio: null, fecha_fin: '2026-12-07', codigo_estado: null },
      ],
      [
        'rango completo',
        '?fecha_inicio=2026-12-01&fecha_fin=2026-12-07',
        {
          fecha_inicio: '2026-12-01',
          fecha_fin: '2026-12-07',
          codigo_estado: null,
        },
      ],
      [
        'un solo día',
        '?fecha_inicio=2026-12-07&fecha_fin=2026-12-07',
        {
          fecha_inicio: '2026-12-07',
          fecha_fin: '2026-12-07',
          codigo_estado: null,
        },
      ],
      [
        'solo estado',
        '?codigo_estado=ANSIOSO',
        { fecha_inicio: null, fecha_fin: null, codigo_estado: 'ANSIOSO' },
      ],
      [
        'rango, estado y paginación',
        '?offset=20&limit=10&fecha_inicio=2026-12-01&fecha_fin=2026-12-07&codigo_estado=TRISTE',
        {
          fecha_inicio: '2026-12-01',
          fecha_fin: '2026-12-07',
          codigo_estado: 'TRISTE',
          offset: 20,
          limit: 10,
        },
      ],
    ])(
      '%s: pasa los filtros sin transformarlos',
      async (_caso, query, esperado) => {
        const { body } = (await como('ADMINISTRATIVO', query).expect(200)) as {
          body: Record<string, unknown>;
        };
        const consulta = { offset: 0, limit: 20, ...esperado };
        expect(listar).toHaveBeenCalledWith(tx, CODIGO, consulta);
        // `total` es el que calcula el repositorio sobre el conjunto filtrado.
        expect(body).toEqual({
          codigo_participante: CODIGO,
          items: expect.any(Array) as unknown,
          total: 7,
          offset: consulta.offset,
          limit: consulta.limit,
        });
      },
    );

    it('conserva el orden descendente que entrega el repositorio, con empate de fecha', async () => {
      const { body } = (await como().expect(200)) as {
        body: Record<string, unknown>;
      };
      expect(
        (body.items as EntradaDiarioAdministrativo[]).map(
          (item) => item.id_entrada,
        ),
      ).toEqual([
        'b0000000-0000-4000-8000-000000000002',
        'a0000000-0000-4000-8000-000000000001',
      ]);
    });

    it.each([
      ['fecha imposible', '?fecha_inicio=2026-02-30'],
      ['fecha final imposible', '?fecha_fin=2026-13-01'],
      ['año cero', '?fecha_inicio=0000-01-01'],
      ['fecha con hora', '?fecha_inicio=2026-12-01T00:00:00Z'],
      ['fecha sin ceros', '?fecha_inicio=2026-12-1'],
      ['fecha vacía', '?fecha_inicio='],
      [
        'inicio posterior al fin',
        '?fecha_inicio=2026-12-08&fecha_fin=2026-12-07',
      ],
      ['fecha repetida', '?fecha_inicio=2026-12-01&fecha_inicio=2026-12-02'],
      ['estado repetido', '?codigo_estado=ANSIOSO&codigo_estado=TRISTE'],
      ['estado en minúsculas', '?codigo_estado=ansioso'],
      ['estado vacío', '?codigo_estado='],
      [
        'estado con caracteres ajenos',
        '?codigo_estado=ANSIOSO%27%20OR%201%3D1',
      ],
      ['limit cero', '?limit=0'],
      ['limit excesivo', '?limit=101'],
      ['limit no entero', '?limit=1.5'],
      ['offset negativo', '?offset=-1'],
      ['offset fuera de rango', '?offset=9007199254740992'],
      ['paginación repetida', '?limit=1&limit=2'],
      ['parámetro ajeno', '?id_usuario=' + PARTICIPANTE],
      ['filtro no soportado', '?nivel_deseo_consumo=3'],
    ])('%s: 400 sin auditar ni consultar', async (_caso, query) => {
      await como('ADMINISTRATIVO', query).expect(400, INVALIDA);
      expect(enTransaccion).not.toHaveBeenCalled();
      expect(insertar).not.toHaveBeenCalled();
      expect(listar).not.toHaveBeenCalled();
    });

    it('un código de participante mal formado también responde 400 con el mismo cuerpo', async () => {
      await http()
        .get(`/admin/participantes/${PARTICIPANTE}/diario`)
        .set('x-prueba-rol', 'ADMINISTRATIVO')
        .expect(400, INVALIDA);
      expect(listar).not.toHaveBeenCalled();
    });

    it('un estado bien formado pero fuera del catálogo responde 400 antes de auditar y leer', async () => {
      await como('ADMINISTRATIVO', '?codigo_estado=FELIZ').expect(
        400,
        INVALIDA,
      );
      expect(pasos).toEqual(['catalogo']);
      expect(buscarParticipante).not.toHaveBeenCalled();
      expect(listar).not.toHaveBeenCalled();
    });
  });

  describe('auditoría', () => {
    it('registra la auditoría antes de leer, en la misma transacción RepeatableRead', async () => {
      await como('ADMINISTRATIVO', '?codigo_estado=NEUTRO').expect(200);
      expect(pasos).toEqual([
        'catalogo',
        'participante',
        'auditoria:EXITOSA',
        'lectura',
      ]);
      expect(enTransaccion).toHaveBeenCalledTimes(1);
      expect(enTransaccion.mock.calls[0][1]).toBe('RepeatableRead');
      expect(insertar).toHaveBeenCalledWith(tx, expect.anything(), false);
    });

    it('refleja los filtros en el detalle y mantiene la trazabilidad existente', async () => {
      await como(
        'COORDINADOR_PSI',
        '?offset=5&limit=10&fecha_inicio=2026-12-01&fecha_fin=2026-12-07&codigo_estado=ANSIOSO',
      ).expect(200);
      const [registro] = registros();
      expect(registro).toMatchObject({
        idUsuario: ACTOR,
        idSesion: ACTOR,
        id_participante: PARTICIPANTE,
        estado_accion: 'EXITOSA',
      });
      expect(registro.detalle).toEqual({
        codigo_participante: CODIGO,
        finalidad_acceso: 'ANALISIS_ADMINISTRATIVO',
        tipo_contenido: 'TEXTO_COMPLETO',
        modulo_origen: 'M08',
        offset: 5,
        limit: 10,
        fecha_inicio: '2026-12-01',
        fecha_fin: '2026-12-07',
        codigo_estado: 'ANSIOSO',
      });
    });

    it('sin filtros los deja en null en el detalle, sin contenido ni identidad', async () => {
      await como().expect(200);
      const [registro] = registros();
      expect(registro.detalle).toMatchObject({
        fecha_inicio: null,
        fecha_fin: null,
        codigo_estado: null,
      });
      const detalle = JSON.stringify(registro.detalle);
      expect(detalle).not.toContain('Texto de la entrada');
      expect(detalle).not.toContain(PARTICIPANTE);
    });

    it('si la auditoría obligatoria falla responde 500 y no lee el diario', async () => {
      insertar.mockRejectedValue(new Error('bitácora caída'));
      const { body } = (await como().expect(500)) as {
        body: Record<string, unknown>;
      };
      expect(body).toMatchObject({ codigo: 'ERROR_REGISTRO_AUDITORIA' });
      expect(JSON.stringify(body)).not.toContain('contenido_texto');
      expect(listar).not.toHaveBeenCalled();
    });

    it('si falla la lectura tras auditar responde 503 y audita el intento fallido', async () => {
      listar.mockRejectedValue(new Error('vista no disponible'));
      await como('ADMINISTRATIVO', '?fecha_inicio=2026-12-01').expect(503, {
        status: 503,
        codigo: 'DIARIO_CONSULTA_NO_DISPONIBLE',
        mensaje: 'No fue posible consultar el diario en este momento.',
      });
      expect(registros().map((r) => r.estado_accion)).toEqual([
        'EXITOSA',
        'FALLIDA',
      ]);
      expect(registros()[1].detalle).toMatchObject({
        motivo: 'CONSULTA_FALLIDA',
        fecha_inicio: '2026-12-01',
      });
    });

    it('participante inexistente y sin consentimiento producen el mismo 404 sin leer', async () => {
      buscarParticipante.mockResolvedValueOnce(null);
      const inexistente = await como().expect(404);
      buscarParticipante.mockResolvedValueOnce({
        idParticipante: PARTICIPANTE,
        consentimientoVigente: false,
      });
      const sinConsentimiento = await como().expect(404);
      expect(inexistente.body).toEqual(NO_DISPONIBLE);
      expect(sinConsentimiento.body).toEqual(NO_DISPONIBLE);
      expect(listar).not.toHaveBeenCalled();
      expect(registros().map((r) => r.detalle)).toEqual([
        expect.objectContaining({ motivo: 'PARTICIPANTE_INEXISTENTE' }),
        expect.objectContaining({ motivo: 'CONSENTIMIENTO_NO_VIGENTE' }),
      ]);
    });
  });

  describe('privacidad y solo lectura', () => {
    it('la respuesta solo trae el contrato seudonimizado, sin filtros ni identidad', async () => {
      const { body } = (await como(
        'ADMINISTRATIVO',
        '?fecha_inicio=2026-12-01&codigo_estado=ANSIOSO',
      ).expect(200)) as { body: Record<string, unknown> };
      expect(Object.keys(body).sort()).toEqual([
        'codigo_participante',
        'items',
        'limit',
        'offset',
        'total',
      ]);
      // Los ítems los mapea campo a campo el repositorio (ver su spec).
      const texto = JSON.stringify(body);
      for (const prohibido of [
        PARTICIPANTE,
        ACTOR,
        'id_usuario',
        'correo',
        'nombre',
        'documento',
        'id_sesion',
        'fecha_inicio',
      ]) {
        expect(texto).not.toContain(prohibido);
      }
    });

    it.each(['post', 'put', 'patch', 'delete'] as const)(
      '%s no existe en la ruta',
      async (metodo) => {
        await http()
          [metodo](RUTA)
          .set('x-prueba-rol', 'ADMINISTRATIVO')
          .expect(404);
        expect(listar).not.toHaveBeenCalled();
      },
    );
  });
});
