import type { EnvioPush, ResultadoIntentoEnvio } from '../domain/push.types';
import { PrismaEnviosPushRepository } from './prisma-envios-push.repository';

const envio: EnvioPush = {
  idEnvio: 'e1',
  idNotificacion: 'n1',
  idUsuario: 'u1',
  payload: { cuerpo: 'Hola', destino: 'CHAT' },
  urgencia: 'normal',
  topic: null,
  expiraEn: new Date(Date.now() + 3_600_000),
  estado: 'EN_PROCESO',
  intentos: 0,
  causa: null,
  entregadoEn: null,
};

const entregada: ResultadoIntentoEnvio = {
  estado: 'ENTREGADA',
  intentos: 1,
  proximoIntentoEn: null,
  causa: null,
  ultimoError: null,
  entregadoEn: new Date(),
};

/**
 * Prisma simulado: cuenta las transacciones abiertas y anota las escrituras.
 * `falla` permite romper una transacción concreta (1 o 2) al confirmar.
 */
function crearCaso({
  estudiante = false,
  falla,
}: { estudiante?: boolean; falla?: number } = {}) {
  const estado = { abiertas: 0, transacciones: 0, escrituras: [] as string[] };
  const fila = {
    estado: 'EN_PROCESO',
    intentos: 0,
    causa: null,
    entregado_en: null,
    expira_en: envio.expiraEn,
    payload: envio.payload,
    id_envio: 'e1',
    id_notificacion: 'n1',
    id_usuario: 'u1',
    propio: true,
  };
  const consultar = (partes: TemplateStringsArray) => {
    const sql = partes.join('?');
    if (sql.includes('RETURNING')) return Promise.resolve([{ marca: 'm1' }]);
    if (sql.includes('fn_estado_usuario_motor'))
      return Promise.resolve([
        {
          silenciado: false,
          es_estudiante: estudiante,
          graduado: false,
          activo: true,
          apagada: false,
        },
      ]);
    if (sql.includes('FROM notificaciones.envios_push'))
      return Promise.resolve([fila]);
    if (sql.includes('AS apagada'))
      return Promise.resolve([{ apagada: false }]);
    return Promise.resolve([]);
  };
  const ejecutarSql = (partes: TemplateStringsArray) => {
    estado.escrituras.push(partes.join('?'));
    return Promise.resolve(1);
  };
  const tx = { $queryRaw: consultar, $executeRaw: ejecutarSql };
  const prisma = {
    ...tx,
    $transaction: async (cuerpo: (t: typeof tx) => Promise<unknown>) => {
      const numero = ++estado.transacciones;
      estado.abiertas++;
      try {
        const resultado = await cuerpo(tx);
        if (numero === falla) throw new Error('Fallo al confirmar');
        return resultado;
      } finally {
        estado.abiertas--;
      }
    },
  };
  const estadoSos = {
    consultarExcluyendoActivacion: jest
      .fn()
      .mockResolvedValue({ en_curso: false, iniciada_en: null }),
  };
  const repositorio = new PrismaEnviosPushRepository(
    prisma as never,
    estadoSos as never,
    {} as never,
  );
  return { repositorio, estado };
}

function proveedorLento() {
  let responder!: (r: ResultadoIntentoEnvio) => void;
  let iniciado!: () => void;
  const llamado = new Promise<void>((resolve) => {
    iniciado = resolve;
  });
  const respuesta = new Promise<ResultadoIntentoEnvio>((resolve) => {
    responder = resolve;
  });
  const ejecutar = jest.fn(() => {
    iniciado();
    return respuesta;
  });
  return { ejecutar, llamado, responder };
}

const pausa = () => new Promise<void>((resolve) => setImmediate(resolve));
const guardaResultado = (sql: string) => sql.includes('ultimo_error =');
const devuelveAPendiente = (sql: string) => sql.includes("estado='PENDIENTE'");

describe('PrismaEnviosPushRepository.intentarProtegido', () => {
  it.each([
    ['sin consulta de SOS', false],
    ['estudiante con consulta de SOS', true],
  ])(
    'no mantiene una transacción abierta mientras espera al proveedor (%s)',
    async (_, estudiante) => {
      const c = crearCaso({ estudiante });
      const p = proveedorLento();
      const intento = c.repositorio.intentarProtegido(envio, p.ejecutar);
      await p.llamado;
      await pausa();

      expect(c.estado.abiertas).toBe(0);
      expect(c.estado.escrituras.filter(guardaResultado)).toHaveLength(0);

      p.responder(entregada);
      await expect(intento).resolves.toMatchObject({ estado: 'ENTREGADA' });
      expect(c.estado.transacciones).toBe(2);
      expect(c.estado.escrituras.filter(guardaResultado)).toHaveLength(1);
    },
  );

  it.each([1, 2])(
    'si la transacción %i falla después de llamar al proveedor, conserva la marca y no reprograma',
    async (falla) => {
      const c = crearCaso({ falla });
      const p = proveedorLento();
      const intento = c.repositorio.intentarProtegido(envio, p.ejecutar);
      const rechazo = expect(intento).rejects.toThrow('Fallo al confirmar');
      p.responder(entregada);
      await rechazo;
      expect(c.estado.escrituras.filter(devuelveAPendiente)).toHaveLength(0);
    },
  );
});
