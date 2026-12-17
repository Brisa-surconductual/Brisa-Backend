import {
  fecha,
  flujoGrupal,
  ids,
} from '../../application/support/testing/arbol-fixtures';
import { ArbolConversacional } from '../entities/flujo/arbol-conversacional.entity';
import { NodoConversacional } from '../entities/flujo/nodo-conversacional.entity';
import { TransicionConversacional } from '../entities/flujo/transicion-conversacional.entity';
import { ReglaValidacion } from '../entities/reglas-validacion/reglas-validacion.entity';
import { OperadorCondicion } from '../enums/operador-condicional.enum';
import { TipoDatoValidacion } from '../enums/tipo-dato-validacion-enum';
import { contenidoNodoInicialSos } from './nodo-inicial-sos.policy';

describe('contenidoNodoInicialSos (RF-43)', () => {
  it('con una transición por defecto omitible cumple el diagnóstico SOS', () => {
    const nodo = new NodoConversacional(
      ids.nodoA,
      ids.flujo,
      ids.tipo,
      'MENSAJE',
      contenidoNodoInicialSos(),
      true,
      1,
      null,
      ids.actor,
      fecha,
      fecha,
    );
    const porDefecto = new TransicionConversacional(
      ids.transicion,
      ids.flujo,
      ids.nodoA,
      ids.nodoB,
      1,
      new ReglaValidacion(
        ids.regla,
        TipoDatoValidacion.NUMERICO,
        false,
        null,
        null,
        null,
        [],
        'Valor no válido',
        OperadorCondicion.SIEMPRE,
        {},
      ),
      fecha,
    );

    const arbol = new ArbolConversacional(flujoGrupal(), [nodo], [porDefecto]);

    expect(arbol.diagnosticarRestriccionesSos().nodo_inicial_invalido).toEqual(
      [],
    );
  });
});
