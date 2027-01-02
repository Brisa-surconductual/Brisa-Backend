import { Injectable, Logger } from '@nestjs/common';
import type { ActorAuditoria } from '../../../../../shared/application/ports/auditoria-administrativa.port';
import { CanalTexto } from '../../../domain/enums/canal-texto.enum';
import { ResultadoValidacionLenguaje as Resultado } from '../../../domain/enums/resultado-validacion-lenguaje.enum';
import type { TextoBrisa } from '../../../domain/entities/texto-brisa.entity';
import {
  validarVoz,
  tonoParaRespaldo,
  TEXTO_NEUTRO,
  mensajesRechazo,
  type FraseBrisa,
} from '../../../domain/policies/voz-brisa.policy';
import {
  TextosBrisaRepository,
  ErrorTextoBrisa,
  type ContextoVoz,
  type ValidarFrase,
} from '../../../domain/repositories/textos-brisa.repository';
import { TerminosNotificacionPort } from '../../ports/terminos-notificacion.port';
import type { ConsultaVozBrisaPort } from '../../ports/consulta-voz-brisa.port';

function resumen({ datos }: TextoBrisa) {
  return {
    id_texto: datos.idTexto,
    estado_recurso: datos.estado,
    resultado_validacion_lenguaje: datos.resultadoValidacion,
  };
}

function verificar(texto: TextoBrisa) {
  const resultado = texto.datos.resultadoValidacion;
  if (!resultado)
    throw new ErrorTextoBrisa(409, 'El texto no tiene validación.');
  if (resultado !== Resultado.APROBADO) {
    throw new RechazoLenguaje(texto, mensajesRechazo[resultado]);
  }
  return resumen(texto);
}

export class RechazoLenguaje extends ErrorTextoBrisa {
  readonly borrador;
  constructor(texto: TextoBrisa, mensaje: string) {
    super(422, mensaje);
    this.borrador = resumen(texto);
  }
}

@Injectable()
export class GestionarTextosBrisaUseCase implements ConsultaVozBrisaPort {
  private readonly logger = new Logger(GestionarTextosBrisaUseCase.name);
  constructor(
    private readonly repo: TextosBrisaRepository,
    private readonly terminos: TerminosNotificacionPort,
  ) {}

  async guardar(actor: ActorAuditoria, frase: FraseBrisa, idAnterior?: string) {
    const entrada = { ...frase, texto: frase.texto.trim() };
    // El límite físico de la columna impide guardar un borrador de más de 500 caracteres.
    if ([...entrada.texto].length > 500 || entrada.texto.includes('\0'))
      throw new ErrorTextoBrisa(
        422,
        mensajesRechazo.RECHAZADO_TERMINO_PROHIBIDO,
      );
    const validar = await this.validador(entrada.canal);
    const texto = await this.repo.guardar(
      actor,
      entrada,
      validar(entrada),
      idAnterior,
    );
    // La transacción se confirma antes de responder 422, para conservar el motivo.
    return verificar(texto);
  }

  async publicar(actor: ActorAuditoria, id: string, restaurar?: number) {
    const validar = await this.validador();
    return verificar(await this.repo.publicar(actor, id, validar, restaurar));
  }

  async listar() {
    return (await this.repo.listar()).map((t) => ({
      ...resumen(t),
      id_serie: t.datos.idSerie,
      version_recurso: String(t.datos.version),
      situacion_voz: t.datos.situacion,
      tono: t.datos.tono,
      canal_texto: t.datos.canal,
      texto_brisa: t.datos.texto,
      motivo:
        t.datos.resultadoValidacion &&
        t.datos.resultadoValidacion !== Resultado.APROBADO
          ? mensajesRechazo[t.datos.resultadoValidacion]
          : null,
    }));
  }

  async alertas() {
    return (await this.repo.alertas()).map((a) => ({
      situacion_voz: a.situacion,
      canal_texto: a.canal,
      detectada_en: a.detectadaEn,
      causa: 'SIN_TEXTO_PUBLICADO',
    }));
  }

  async resolver(contexto: ContextoVoz) {
    try {
      const validar = await this.validador(contexto.canal);
      const texto = await this.repo.resolver(contexto, validar);
      if (texto)
        return {
          texto_brisa: texto.datos.texto,
          tono: texto.datos.tono,
          respaldo: false,
        };
    } catch {
      this.logger.error(
        'No se pudo consultar la voz de Brisa. Se usa el respaldo neutro.',
      );
    }
    return {
      texto_brisa: TEXTO_NEUTRO,
      tono: tonoParaRespaldo(contexto.situacion),
      respaldo: true,
    };
  }

  private async validador(canal?: CanalTexto): Promise<ValidarFrase> {
    if (canal === CanalTexto.APP) return validarVoz;
    try {
      const lista = await this.terminos.consultar();
      return (frase) => validarVoz(frase, lista);
    } catch {
      throw new ErrorTextoBrisa(
        503,
        'No se pudo comprobar la lista de términos de notificaciones.',
      );
    }
  }
}
