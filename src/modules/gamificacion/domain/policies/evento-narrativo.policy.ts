import { randomUUID } from 'node:crypto';
import { RegistroBitacora } from '../entities/registro-bitacora.entity';
import { ResultadoValidacionLenguaje } from '../enums/resultado-validacion-lenguaje.enum';
import { EstadoPerfil } from '../enums/estado-perfil.enum';
import { EstadoRecursoBrisa } from '../enums/estado-recurso-brisa.enum';
import { EtapaBrisa } from '../enums/etapa-brisa.enum';
import { FaseNarrativa } from '../enums/fase-narrativa.enum';
import { TipoEventoNarrativo } from '../enums/tipo-evento-narrativo.enum';
import { EventoNarrativoInvalidoException } from '../exceptions/evento-narrativo-invalido.exception';

/** Contrato interno con el que M-06 avisa un cambio (HU-02). */
export interface EventoNarrativo {
  /** Si no llega, se genera. Evita duplicar el registro al reintentar. */
  id_evento?: string;
  tipo_evento: TipoEventoNarrativo;
  /** El estudiante cuya historia cambió; en Brisa, quien hizo el cambio. */
  id_usuario: string;
  id_recurso_narrativo?: string | null;
  estado_anterior?: Record<string, unknown> | null;
  estado_nuevo?: Record<string, unknown> | null;
  marca_temporal: string;
  id_sesion?: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

type Validador = (valor: unknown) => boolean;

const uuid: Validador = (v) => typeof v === 'string' && UUID.test(v);
const entero: Validador = (v) => Number.isInteger(v) && (v as number) >= 0;
const codigo =
  (catalogo: Record<string, string>): Validador =>
  (v) =>
    Object.values(catalogo).includes(v as string);

// RF-119: lista cerrada de campos. Así no entra texto libre ni dato clínico.
const CAMPOS: Record<string, Validador> = {
  capitulo_activo: uuid,
  fase: codigo(FaseNarrativa),
  etapa: codigo(EtapaBrisa),
  estado_perfil: codigo(EstadoPerfil),
  desfase_unidades: entero,
  id_logro: uuid,
  estado_recurso: codigo(EstadoRecursoBrisa),
  resultado_validacion_lenguaje: codigo(ResultadoValidacionLenguaje),
  id_version: uuid,
  version: entero,
};

const PERFIL = [
  'capitulo_activo',
  'fase',
  'etapa',
  'estado_perfil',
  'desfase_unidades',
];

const CAMPOS_POR_TIPO: Record<TipoEventoNarrativo, readonly string[]> = {
  [TipoEventoNarrativo.INICIALIZACION_CRONOGRAMA]: PERFIL,
  [TipoEventoNarrativo.AVANCE_CAPITULO]: ['capitulo_activo', 'fase'],
  [TipoEventoNarrativo.DESBLOQUEO_LOGRO]: ['id_logro'],
  [TipoEventoNarrativo.CAMBIO_ETAPA]: ['etapa'],
  [TipoEventoNarrativo.GRADUACION_SIMBOLICA]: PERFIL,
  [TipoEventoNarrativo.ACTIVACION_MODULO]: PERFIL,
  [TipoEventoNarrativo.DESACTIVACION_MODULO]: PERFIL,
  [TipoEventoNarrativo.GESTION_RECURSO_BRISA]: [
    'estado_recurso',
    'resultado_validacion_lenguaje',
    'id_version',
    'version',
  ],
};

const EXIGEN_RECURSO: ReadonlySet<TipoEventoNarrativo> = new Set([
  TipoEventoNarrativo.AVANCE_CAPITULO,
  TipoEventoNarrativo.DESBLOQUEO_LOGRO,
  TipoEventoNarrativo.GESTION_RECURSO_BRISA,
]);

function exigirCompleto(condicion: boolean): void {
  if (!condicion)
    throw new EventoNarrativoInvalidoException('EVENTO_INCOMPLETO');
}

function estado(
  tipo: TipoEventoNarrativo,
  valor: unknown,
): Readonly<Record<string, unknown>> | null {
  if (valor === undefined || valor === null) return null;
  const permitido =
    typeof valor === 'object' &&
    !Array.isArray(valor) &&
    Object.entries(valor).every(
      ([campo, dato]) =>
        CAMPOS_POR_TIPO[tipo].includes(campo) &&
        (dato === null || CAMPOS[campo](dato)),
    );
  if (!permitido) {
    throw new EventoNarrativoInvalidoException('ESTADO_NO_PERMITIDO');
  }
  return { ...(valor as Record<string, unknown>) };
}

/** RF-119: valida el aviso y arma el registro de la bitácora. */
export function crearRegistroBitacora(
  evento: EventoNarrativo,
): RegistroBitacora {
  const tipo = evento.tipo_evento;
  if (!Object.values(TipoEventoNarrativo).includes(tipo)) {
    throw new EventoNarrativoInvalidoException('TIPO_EVENTO_NO_PERMITIDO');
  }
  const idRecurso = evento.id_recurso_narrativo ?? null;
  const idSesion = evento.id_sesion ?? null;
  const marca = new Date(evento.marca_temporal ?? '');

  exigirCompleto(uuid(evento.id_usuario));
  exigirCompleto(evento.id_evento === undefined || uuid(evento.id_evento));
  exigirCompleto(!Number.isNaN(marca.getTime()));
  exigirCompleto(
    idRecurso === null ? !EXIGEN_RECURSO.has(tipo) : uuid(idRecurso),
  );
  exigirCompleto(idSesion === null || uuid(idSesion));

  return new RegistroBitacora({
    idRegistro: evento.id_evento ?? randomUUID(),
    tipoEvento: tipo,
    idUsuario: evento.id_usuario,
    idRecursoNarrativo: idRecurso,
    estadoAnterior: estado(tipo, evento.estado_anterior),
    estadoNuevo: estado(tipo, evento.estado_nuevo),
    idSesion,
    marcaTemporal: marca,
    fechaRegistro: new Date(),
  });
}
