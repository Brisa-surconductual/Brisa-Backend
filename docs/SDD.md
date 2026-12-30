# Metodología SDD (Spec-Driven Development) — Brisa Backend

> **Estado:** en construcción. Este documento es la **fuente de verdad** del proceso de especificación del backend de Brisa. Se construye y ajusta de forma incremental; cualquier cambio de proceso se refleja aquí antes que en la práctica diaria.

## 1. Propósito

Formalizar cómo se especifica, discute y aprueba una funcionalidad **antes** de implementarla, sin que eso signifique generar un `.md` nuevo por cada HU/RF:

- El código sea consecuencia de un contrato aprobado, no al revés — ese contrato puede ser este documento, el Excel de RF, o algo que el usuario describe/pega en el chat; no requiere un archivo nuevo en `docs/`.
- Exista un único lugar (este documento) donde consultar la arquitectura, convenciones y proceso vigentes, sin depender de memoria, chats o el propio código como única referencia para **eso**.
- Los contratos ya existentes en `docs/` (`CONTRATO_HUxx`, `CONTRATO_RFxx`) se mantienen como están, sin tocarlos ni consolidarlos. **No se crean `CONTRATO_*.md` nuevos ni otros `.md` de spec/decisión técnica salvo que el usuario lo pida explícitamente para un caso puntual** (ver sección 7). El valor de este documento está en el proceso y la arquitectura, no en multiplicar archivos.

### 1.1 Autoridad y consistencia de este documento

- **Solo se edita con autorización de Samuel Perdomo.** Ninguna persona ni agente de IA modifica este documento sin su autorización previa y explícita para ese cambio. Aplica a todas las secciones, incluida la tabla índice de la sección 9. Quien necesite un cambio lo propone y espera la autorización.
- **Toda inconsistencia se informa y se corrige.** No se ignora, ni se elige en silencio una de las versiones. Aplica a:
  1. **Inconsistencias con el SDD:** el código, un PR, un contrato o la práctica diaria no cumplen lo que dice este documento.
  2. **Contradicciones dentro del SDD:** dos secciones de este documento dicen cosas distintas.
  3. **Contradicciones entre el SDD del backend y el del frontend** (`Brisa-Frontend/docs/SDD_contrato_especificacion.md`).
- **Cómo se procede:**
  1. Se informa a Samuel Perdomo, citando el archivo y la sección de cada parte, en qué se contradicen y la corrección propuesta.
  2. Samuel Perdomo decide qué versión prevalece. Hasta entonces no se avanza en lo que dependa de ese punto.
  3. Se corrige donde corresponda: el código o el documento. Si la contradicción es entre los dos SDD, se dejan alineados ambos. Las desviaciones ya registradas en 2.3.6 se corrigen en una tarea aparte, como indica esa sección.

## 2. Contexto del proyecto

**Brisa** es una PWA (Progressive Web App) que ofrece terapia cognitivo-conductual para promover la cesación del vapeo (cigarrillo electrónico), desarrollada como proyecto de grado en el Semillero Surconductual (USCO).

Este repositorio es el **backend**. Stack completo del proyecto:

| Componente | Tecnología |
| --- | --- |
| Backend | NestJS |
| Base de datos | PostgreSQL |
| ORM | Prisma |
| Frontend | React + Tailwind CSS |
| Despliegue backend | Render (desde la rama `master`) |
| Despliegue de base de datos | Neon (dos bases compartidas: desarrollo/pruebas y producción) durante el desarrollo; después, un servicio de pago en la nube (ver 2.2) |

### 2.1 Flujo de ramas y despliegue

Se manejan 3 ramas principales:

| Rama | Rol |
| --- | --- |
| `develop` | Integración de funcionalidades en desarrollo. |
| `test` | Rama de evaluación/QA de lo integrado en `develop`, antes de promover a `master`. |
| `master` | Producción. Al hacer merge aquí, Render despliega el backend automáticamente. |

Flujo estándar de un desarrollador:

1. Crea su propia rama `feat/...` desde `develop`.
2. Envía el PR apuntando a `develop`.
3. Tras la revisión, el PR se mergea a `develop`.
4. Cuando se vaya a probar, `develop` se lleva a `test` y se evalúa ahí. Lo que haya que corregir vuelve a entrar por un PR a `develop`.
5. Lo ya evaluado pasa de `develop` a `master` (dispara el despliegue en Render).

Los PR de funcionalidades y correcciones se envían **siempre a `develop`**, nunca a `test` ni a `master`.

### 2.2 Gestión de la base de datos (migraciones)

La base de datos PostgreSQL vive en Neon y el backend se conecta con el usuario `brisa_app`, que tiene permisos CRUD sobre registros (no DDL directo). Hay **dos bases de datos, ambas compartidas por el equipo**:

| Base | Uso | Cuándo recibe las migraciones |
| --- | --- | --- |
| Desarrollo/pruebas | Trabajo diario y evaluación de lo integrado. | Al llegar a `develop` o a `test` (`prisma-migrate-test-dev.yml`). |
| Producción | Datos reales de la aplicación desplegada. | Al llegar a `master`, antes del despliegue (job `migrate` de `backend.yml`). |

Mientras no se decida otra cosa, solo se trabaja contra la base de desarrollo/pruebas.

> **Neon es solo para la etapa de desarrollo.** Cuando termine el desarrollo, la base de datos se migrará a un servicio de pago en la nube: Azure, AWS o DigitalOcean (proveedor por definir).

Regla operativa: **la base de datos se gestiona siempre por migraciones, nunca editando `schema.prisma` a mano para luego aplicarlo directo.**

1. Si se necesita un cambio en la base de datos, se crea una migración Prisma.
2. Se envía un PR con esa migración.
3. Al mergear el PR a `develop`, un GitHub Action aplica la migración sobre la base de desarrollo/pruebas. A producción llega solo cuando pasa a `master`. Una migración nunca se aplica por cuenta propia sobre una base compartida.
4. Cada desarrollador debe hacer `pull` y regenerar el cliente de Prisma localmente para quedar sincronizado.

### 2.3 Arquitectura

- **Arquitectura Hexagonal (Ports & Adapters)** + **Monolito Modular**.
- Orientación **Screaming Architecture** (la estructura de carpetas grita el dominio, no el framework).
- Principios **SOLID** y de **POO** aplicados de forma consistente en todos los módulos.

Las subsecciones siguientes documentan la anatomía real del repositorio (relevada directamente de `src/`, `prisma/`, `test/`, etc.) para que la creación de archivos nuevos **siga siempre** este orden, en vez de inventar una ubicación o un sufijo distinto cada vez. Se excluye `.idea` (configuración local del IDE, no es parte de la arquitectura).

#### 2.3.1 Anatomía de la raíz del repositorio

| Carpeta/archivo | Contenido |
| --- | --- |
| `.github/workflows/` | CI: build/test del backend (`backend.yml`), generación y despliegue de migraciones Prisma (`prisma-generate-schema.yml`, `prisma-migrate-deploy.yml`, `prisma-migrate-test-dev.yml`, `prisma-pr-check.yml`), `release.yml`. Implementa el flujo descrito en 2.2. Los PR hacia `master`, `test` y `develop` ejecutan Sonar y `prisma-pr-check.yml`, que antes de fusionar revisa las migraciones y corre las pruebas unitarias en un job y todas las e2e en otro (`scripts/e2e-ci.mjs`, con PostgreSQL y Redis desechables). `backend.yml` no corre en los PR: se ejecuta en push a `master` y `feat/despliegue-render`, o a mano. |
| `config/` | Variables de entorno (`.env`, plantilla `env.txt`). No contiene código. |
| `dist/` | Salida de build de Nest. Generado, no se edita a mano. |
| `docs/` | Especificaciones (`CONTRATO_*`) y este documento de metodología. |
| `prisma/` | `schema.prisma` (modelo generado desde migraciones, nunca al revés), `migrations/` (migraciones aplicadas y vigentes, orden cronológico, inmutables una vez mergeadas), `migrations_backup/` (migraciones retiradas/superadas, se conservan por trazabilidad histórica), `generated/` (cliente de Prisma generado), `sql/` (SQL crudo para lo que el DSL de migraciones de Prisma no expresa directamente, p. ej. triggers/funciones), `prisma.module.ts` + `prisma.service.ts` (módulo Nest global que envuelve `PrismaClient`), y `prisma.config.ts` en la raíz. |
| `scripts/` | Utilidades Node fuera del runtime de Nest: `create-migration.js` (helper de migraciones), `check-production.cjs` / `verify-rf25c-db.cjs` (verificación puntual contra la BD), `deploy-render.mjs` (hook de despliegue). |
| `src/` | Código fuente de la aplicación. Ver 2.3.2 y 2.3.3. |
| `test/` | Pruebas e2e/integración, separadas de los `*.spec.ts` unitarios que viven junto al código. Ver 2.3.5. |
| `package.json`, `tsconfig*.json`, `nest-cli.json`, `eslint.config.mjs`, `.prettierrc` | Configuración de build, lint y formato. |
| `Dockerfile*`, `docker-compose.yaml`, `render.yaml` | Empaquetado y despliegue. |

#### 2.3.2 Anatomía de `src/`

```text
src/
├── main.ts            # bootstrap de Nest (único punto de entrada del proceso)
├── app.module.ts       # módulo raíz: importa Prisma + cada módulo de modules/ + shared/
├── modules/
│   └── <modulo>/        # uno por módulo de negocio (ver mapa de módulos, sección 4)
└── shared/
    ├── application/
    │   ├── contracts/      # tipos de los contratos internos entre módulos (sin lógica)
    │   └── ports/          # puertos transversales que usan 2 o más módulos
    ├── domain/
    │   └── exceptions/   # SOLO clases base abstractas de error y la categoría TipoErrorDominio (ver 2.3.7)
    ├── infrastructure/
    │   ├── messaging/      # configuración común de mensajería (Redis)
    │   └── persistence/    # adaptadores Prisma de los puertos transversales
    └── presentation/     # únicamente primitivas de presentación genuinamente transversales
        ├── controllers/    # endpoints que no son de ningún módulo (health)
        ├── decorators/
        ├── filters/      # filtro global único de excepciones (ver 2.3.7)
        ├── guards/
        └── http/           # tipado común de la petición
```

`shared/` contiene piezas comunes a todos los módulos. `shared/domain/exceptions/` reúne las bases abstractas y las categorías semánticas de error, y `shared/presentation/filters/` aloja la traducción global a HTTP. Las excepciones concretas y los formatos particulares de cada contrato pertenecen a `modules/<modulo>/`.

`shared/application/` reúne lo que dos o más módulos necesitan nombrar sin depender uno del otro: en `contracts/`, los datos que viajan entre ellos (p. ej. `EventoRegistroCompletado`, de M-1 a M-7); en `ports/`, los puertos transversales (p. ej. `CohorteParticipantePort`). El puerto que usa un solo módulo para hablar con otro sigue en `modules/<modulo>/application/ports/`. `shared/infrastructure/` contiene solo lo técnico que sirve a varios módulos, incluidos los adaptadores de esos puertos transversales.

#### 2.3.3 Anatomía de un módulo (`src/modules/<modulo>/`)

Todo módulo sigue las 4 capas de la arquitectura hexagonal, como subcarpetas de primer nivel: `domain/`, `application/`, `infrastructure/`, `presentation/`, más un `<modulo>.module.ts` en la raíz del módulo que ensambla las cuatro capas para Nest.

```text
modules/<modulo>/
├── <modulo>.module.ts
├── domain/
│   ├── entities/[<feature>/]*.entity.ts     #Objetos de dominio, casi siempre se  
│   ├── enums/*.enum.ts
│   ├── exceptions/*.exception.ts            # reglas que la entidad/VO/policy detecta sola; extienden ExcepcionDominio (2.3.7)
│   ├── policies/*.policy.ts
│   ├── repositories/*.repository.ts        # puertos de persistencia (interfaces)
│   ├── results/*.ts                         # interfaces que no son contratos (contextos, envolturas, modelos de lectura)
│   └── value-objects/*.vo.ts
├── application/
│   ├── dto/<feature>/*.dto-request.ts
│   ├── dto/<feature>/*.dto-response.ts
│   ├── exceptions/*.exception.ts            # errores de orquestación del caso de uso; sin HTTP (2.3.7)
│   ├── ports/*.port.ts                      # puertos de infraestructura NO persistentes (+ los errores técnicos que forman parte de su contrato)
│   ├── services/*.service.ts
│   ├── support/[testing/]*                  # helpers y fixtures internos de la capa
│   ├── use-cases/<feature>/*.use-case.ts    # un caso de uso = una operación de aplicación
│   └── <modulo>.providers.ts                # wiring de DI de esta capa
├── infrastructure/                          # no define excepciones propias: traduce errores técnicos (2.3.7)
│   ├── config/*.config.ts
│   ├── cron/*.cron.ts
│   ├── mappers/*.mapper.ts                  # entidad de dominio <-> modelo Prisma
│   ├── messaging/*.listener.ts|*.publisher.ts  # eventos entre módulos (@nestjs/event-emitter)
│   ├── persistence/prisma-<entidad>.repository.ts  # implementa domain/repositories
│   ├── security/*.ts                        # hashers, generadores de token
│   ├── storage/*.adapter.ts                 # S3 u otros proveedores externos
│   ├── validation/*.adapter.ts
│   └── <modulo>.providers.ts                # liga implementaciones a los puertos de domain/application
└── presentation/
    ├── controllers/<feature>/*.controller.ts
    ├── decorators/*.decorator.ts
    ├── filters/*.filter.ts                  # solo filtros de un contrato puntual, con @UseFilters (2.3.7)
    ├── guards/*.guard.ts
    ├── http/*-request.ts                    # tipado de Request autenticado/ampliado
    ├── interceptors/*.interceptor.ts
    └── <modulo>.providers.ts
```

Reglas de capa (lo que ya se viene cumpliendo en el módulo `chat`, el más maduro, y que se toma como referencia):

- **`domain/`** no importa Nest ni Prisma. Son clases/tipos TypeScript puros: entidades, value objects, políticas de negocio y las **interfaces** de los repositorios (nunca su implementación). Sus excepciones tampoco conocen HTTP (ver 2.3.7).
- **`application/`** orquesta casos de uso contra los puertos de `domain/repositories` y `application/ports`. Un caso de uso (`*.use-case.ts`) es la única puerta de entrada que un controlador puede llamar; no se invoca un repositorio ni un mapper directamente desde `presentation/`.
- **`infrastructure/`** es la única capa que conoce Prisma, S3, proveedores de correo, criptografía concreta, etc. Implementa los puertos definidos en `domain/` (repositorios) y `application/` (ports) y los liga mediante `<modulo>.providers.ts`.
- **`presentation/`** solo traduce HTTP ↔ caso de uso: valida con DTOs, aplica guards/decorators/filters/interceptors, y delega en `application/use-cases`.
- **Un único `<modulo>.module.ts` por módulo.** Cada módulo de negocio de `src/modules/` expone exactamente un módulo Nest en su raíz, nombrado `<modulo>.module.ts`. No se crean módulos Nest por feature o por capa (`<modulo>-<feature>.module.ts`); las features se separan por carpeta, no por módulo. Lo que otro módulo necesite se publica en el `exports` de ese único módulo, y solo como puertos (`application/ports`) o casos de uso, nunca clases de infraestructura.
  - **Excepción (M-7):** `notificaciones` conserva además `banco-mensajes.module.ts` (RF-84 a RF-86) y `parametros-notificacion.module.ts` (RF-87 a RF-89), para que M-8 administre contenido y configuración sin cargar el envío push. Ambos declaran sus proveedores en el propio `.module.ts`. No es un precedente para otros módulos.
  - **Excepción (M-3):** `chat` conserva además dos módulos para no formar ciclos de dependencias. `chat-lectura.module.ts` publica las lecturas del chat que consume M-5 (`ActividadChatPort`, `VariablesEtiquetadasPort`, `PerfilClinicoVigentePort`); evita el ciclo `chat` → `administrativo` → `seguimiento` → `chat`. `sos-lectura.module.ts` (RF-161) solo publica `EstadoSosPort` para que M-7 consulte el estado SOS; evita el ciclo `usuarios` → `notificaciones` → módulos del chat que usan `cronograma` → `usuarios`. Ambos declaran sus proveedores en el propio `.module.ts`. No es un precedente para otros módulos.
- **El wiring de DI vive en `<modulo>.providers.ts` de cada capa, no en el módulo.** `application/<modulo>.providers.ts` exporta el arreglo `<Modulo>ApplicationProviders` (casos de uso, servicios y alias de puertos con `useExisting`); `infrastructure/<modulo>.providers.ts` exporta `<Modulo>InfrastructureProviders` (cada puerto ligado a su adaptador con `{ provide: Puerto, useClass: Adaptador }`, más workers, listeners y crons); `presentation/<modulo>.providers.ts` exporta `<Modulo>PresentationProviders` (los controladores). El `<modulo>.module.ts` solo declara `imports`, `exports` y esparce esos tres arreglos (`controllers: [...<Modulo>PresentationProviders]`, `providers: [...<Modulo>ApplicationProviders, ...<Modulo>InfrastructureProviders]`); las únicas piezas que puede declarar directamente son las transversales de `shared/` (p. ej. `RolesGuard`). Un archivo nuevo (caso de uso, repositorio, adaptador, controlador) se registra en el `providers.ts` de su capa, nunca en el módulo.
- **Los tests de integración/e2e importan el módulo único** (`<Modulo>Module`), no versiones parciales del módulo; si necesitan aislar una pieza usan `overrideProvider`/`overrideGuard`.
- La comunicación **entre módulos** (coherente con las dependencias de la sección 4: p. ej. Chat y Cronograma dependiendo de Usuarios) admite dos mecanismos. En ninguno se importan directamente clases internas de otro módulo:
  - **Eventos**, para notificar que algo ocurrió sin esperar respuesta: `infrastructure/messaging` (`*.listener.ts` / `*.publisher.ts` sobre `@nestjs/event-emitter`).
  - **Puertos exportados**, para consultar o pedir algo y recibir la respuesta en el mismo proceso: el módulo dueño publica un puerto (`application/ports`) o un caso de uso en el `exports` de su `<modulo>.module.ts`, y el consumidor lo inyecta (p. ej. `DatosDiarioSeguimientoPort`, que exporta `DiarioModule` y consume M-05).

#### 2.3.4 Convención de sufijos por tipo de archivo

| Sufijo/patrón | Capa / carpeta | Significado |
| --- | --- | --- |
| `*.entity.ts` | `domain/entities` | Entidad o agregado de dominio. |
| `*.enum.ts` | `domain/enums` | Enumeración de dominio. |
| `*.exception.ts` | `domain/exceptions`, `application/exceptions`, `shared/domain/exceptions` (solo bases abstractas) | Error de negocio/aplicación (no HTTP). Extiende `ExcepcionDominio` o `ExcepcionInfraestructura` de `shared/`; nunca una clase de `@nestjs/common`. Ver 2.3.7. |
| `*.policy.ts` | `domain/policies` | Regla de negocio reutilizable que no pertenece a una sola entidad. |
| `*.repository.ts` | `domain/repositories` | **Puerto** de persistencia (interfaz). |
| `*.vo.ts` | `domain/value-objects` | Value object con sus propias invariantes. |
| `*.dto-request.ts` / `*.dto-response.ts` | `application/dto/<feature>` | Contrato de entrada/salida de un caso de uso. |
| `*.port.ts` | `application/ports` | Puerto de infraestructura no persistente (storage, email, hashing, tokens, publishers). |
| `*.service.ts` | `application/services` | Lógica compartida entre varios casos de uso. |
| `*.use-case.ts` (+ `*.use-case.spec.ts` colocado) | `application/use-cases/<feature>` | Una operación de aplicación = una clase. |
| `*.config.ts` | `infrastructure/config` | Configuración derivada de variables de entorno. |
| `*.cron.ts` | `infrastructure/cron` | Tarea programada (`@nestjs/schedule`). |
| `*.mapper.ts` | `infrastructure/mappers` | Traducción entidad de dominio ↔ modelo Prisma. |
| `*.listener.ts` / `*.publisher.ts` | `infrastructure/messaging` | Adaptadores de eventos entre módulos. |
| `prisma-<entidad>.repository.ts` | `infrastructure/persistence` | Implementación concreta de un puerto `domain/repositories`. |
| `*.adapter.ts` | `infrastructure/storage`, `infrastructure/validation` | Integración con un proveedor/formato externo. |
| `*.controller.ts` (+ `*.controller.spec.ts` o `*.http.spec.ts`) | `presentation/controllers/<feature>` | Endpoint HTTP. |
| `*.decorator.ts` | `presentation/decorators` | Decorador de parámetro/metadata de Nest. |
| `*.filter.ts` | `presentation/filters`, `shared/presentation/filters` | Exception filter de Nest. El global vive en `shared/`; los de módulo se aplican con `@UseFilters`, nunca con `APP_FILTER`. |
| `*.guard.ts` | `presentation/guards` | Guard de autenticación/autorización. |
| `*.interceptor.ts` | `presentation/interceptors` | Interceptor de request/response. |
| `<modulo>.module.ts` | raíz del módulo | Ensambla las 4 capas para Nest. |
| `<modulo>.providers.ts` | raíz de cada capa que lo requiera | Wiring de DI de esa capa (puede existir uno en `application/`, otro en `infrastructure/` y otro en `presentation/` del mismo módulo). |

#### 2.3.5 Pruebas: unitarias vs. e2e/integración

- **Unitarias**: `*.spec.ts` colocado junto al archivo que prueba, dentro de `src/modules/<modulo>/...` (p. ej. `crear-flujo-conversacional.use-case.spec.ts` al lado de `crear-flujo-conversacional.use-case.ts`).
- **e2e / integración**: viven en `test/<modulo>/`, con su propio `test/jest-<modulo>-e2e.json` cuando el módulo lo requiere (`chat`, `cronograma`) o el genérico `test/jest-e2e.json`. Fixtures de estos tests van en `test/<modulo>/fixtures/`.
- Un archivo nuevo de dominio/aplicación/infraestructura que introduce lógica no trivial se acompaña de su `*.spec.ts` en el mismo PR; no se deja para después.

#### 2.3.6 Inconsistencias detectadas (no replicar en archivos nuevos)

El relevamiento de `src/` muestra que módulos más antiguos (`cronograma`, `usuarios`, `administrativo`) se desviaron de la convención que sí sigue el módulo más reciente y completo (`chat`). Para archivos **nuevos**, se usa siempre la forma canónica; corregir lo existente es una tarea aparte (no se renombra como efecto colateral de otra tarea):

| Desviación encontrada | Canónico | Dónde aparece la desviación |
| --- | --- | --- |
| `domain/exeption` (singular, mal escrito) | `domain/exceptions` | `cronograma`, `usuarios` |
| `domain/*.ts` plano (enums, results, entidades y reglas mezclados) | `domain/{entities,enums,exceptions,results,value-objects}` | `administrativo`: **corregido** en `fix/RefactorizarModuloAdministrativo` ([`M08_DOMINIO_DECISIONES_TECNICAS.md`](M08_DOMINIO_DECISIONES_TECNICAS.md)); pendiente la capa de aplicación |
| `application/service` (singular) | `application/services` | `cronograma` |
| Controladores planos en `presentation/*.controller.ts` | `presentation/controllers/<feature>/*.controller.ts` | `cronograma` |
| `acceso.decorators.ts` (sufijo en plural) | `*.decorator.ts` (singular) | `chat` |
| Excepciones de dominio que extienden `NotFoundException`, `ConflictException`, etc. de `@nestjs/common` | Extender `ExcepcionDominio` / `ExcepcionInfraestructura` de `shared/` (2.3.7) | `cronograma`, `usuarios` |
| Excepciones de aplicación con status HTTP (`HttpException` o tablas `[status, mensaje]`) | Solo `codigo` en aplicación; status y cuerpo en presentación (2.3.7) | `administrativo`, `chat` |
| Repositorios Prisma que lanzan `ConflictException` / `NotFoundException` | Traducir a excepciones de dominio/puerto con `cause` (2.3.7) | `cronograma` |
| `catch` que relanza si es `HttpException` y envuelve el resto (`ejecutarSeguro`, `ejecutarPermisoAuditado`, servicios de cronograma) | Sin `catch` defensivo; el filtro global atiende lo desconocido (2.3.7) | `chat`, `administrativo`, `cronograma` |
| `ErrorConversacionalFilter` registrado con `APP_FILTER` (global para toda la app) | `AppModule` registra `ExcepcionesGlobalFilter`. Los controladores del contrato conversacional aplican `ErrorConversacionalFilter` con `@UseFilters`. | `chat` |
| `TipoErrorDominio` y clase base de error duplicadas por módulo | Las bases de Chat y Administrativo extienden `ExcepcionDominio` y comparten `TipoErrorDominio` de `shared/domain/exceptions`. | `chat`, `administrativo` |
| Carpeta `infrastructure/expetions` | Traductores en la carpeta de su tecnología (p. ej. `infrastructure/persistence/`) | `administrativo` |

Las filas sobre excepciones registran el diagnóstico de la HU de refactor. La sección 2.3.7 define la convención que deben seguir los cambios de cada módulo.

#### 2.3.7 Manejo de errores y excepciones

Regla de oro: **se lanza en cualquier capa, se traduce solo en las fronteras, se captura solo donde se puede decidir algo.** Ninguna capa salvo `presentation/` sabe qué es un status HTTP.

##### Qué va en `shared/` y qué va en el módulo

Cada módulo **sigue teniendo sus propias excepciones**; `shared/` solo aporta las clases base y la traducción global a HTTP.

| Ubicación | Qué contiene | Criterio para incluir algo ahí | Ejemplos |
| --- | --- | --- | --- |
| `shared/domain/exceptions/` | Clases base **abstractas** y la categoría de error. Ninguna excepción concreta. | Sería idéntico en todos los módulos **y** no nombra ningún concepto de negocio. | `ExcepcionDominio` (con `tipo`, `codigo`, `detalles`), `ExcepcionInfraestructura` (con `cause` obligatoria), `TipoErrorDominio` |
| `shared/presentation/filters/` | Filtro global único y tabla categoría → status HTTP. | Traduce cualquier error a HTTP sin importar el módulo. | `ExcepcionesGlobalFilter`, `HTTP_POR_TIPO` |
| `<modulo>/domain/exceptions/` | Invariantes o reglas que la **entidad, VO o policy** detecta con sus propios datos, sin I/O y sin saber qué caso de uso la invoca. | "¿Se puede verificar dentro de la entidad/policy, sin repositorio?" → sí. | `FechasPausaInvalidasException`, `SesionNoPausableException`, `UsuarioMenorEdadException` |
| `<modulo>/application/exceptions/` | Errores de **orquestación**: surgen al combinar repositorios, actor, permisos, parámetros o a otro módulo. | La regla necesita consultar algo o depende del caso de uso. | `CohorteNoEncontradaException` (el repositorio devolvió `null`), `CursorBitacoraInvalidoException`, `CredencialesInvalidasException` |
| `<modulo>/domain/repositories/` o `<modulo>/application/ports/` | Errores **técnicos** que forman parte del contrato de un puerto (lo que la aplicación puede recibir de él). | La aplicación necesita reaccionar a ese fallo y no puede importar de `infrastructure/`. | `PersistenciaNoDisponibleException extends ExcepcionInfraestructura` |
| `<modulo>/infrastructure/` | **No define excepciones que salgan de la capa.** Solo traductores. | Un error de Prisma, S3, correo, etc. se traduce aquí, donde nace. | `P2002` → `NombreCohorteDuplicadoException`; `P2025` → `…NoEncontradaException`; resto → `PersistenciaNoDisponibleException` con `cause` |
| `<modulo>/presentation/` | **No define clases de excepción.** Solo filtros de un contrato puntual (`@UseFilters`), tablas de mapeo y catálogos de mensajes. | El contrato HTTP de ese endpoint exige un cuerpo distinto al global. | `ErrorConversacionalFilter`, `catalogo-errores-conversacionales.ts` |

Árbol de decisión para una excepción nueva:

```text
1. ¿Es una clase base abstracta o una categoría, igual para todos los módulos?
   └─ Sí → shared/domain/exceptions
2. ¿Es un fallo técnico (BD, red, almacenamiento, proveedor externo)?
   └─ Sí → se declara en el puerto del módulo (domain/repositories o application/ports),
           extiende ExcepcionInfraestructura y se lanza desde infrastructure con `cause`
3. ¿La entidad / VO / policy lo detecta sola, con sus propios datos y sin I/O?
   └─ Sí → <modulo>/domain/exceptions
4. En cualquier otro caso (necesita repositorio, actor, permisos, parámetros u otro módulo)
   └─ <modulo>/application/exceptions
```

Las preguntas se responden en orden y la primera que da "Sí" decide la ubicación. Una excepción concreta, aunque su nombre sea genérico (p. ej. `PersistenciaNoDisponibleException`), nunca va en `shared/`: se declara en el puerto del módulo que la usa.

##### Categorías de error

`TipoErrorDominio` es semántico, no HTTP. La tabla de traducción vive **solo** en `shared/presentation/filters`:

| `tipo` | Significado | HTTP |
| --- | --- | --- |
| `SOLICITUD_INVALIDA` | Datos de entrada incorrectos según una regla de negocio. | 400 |
| `NO_AUTENTICADO` | No hay identidad válida (credenciales, sesión). | 401 |
| `PROHIBIDO` | Hay identidad pero no permiso. | 403 |
| `NO_ENCONTRADO` | El recurso pedido no existe. | 404 |
| `CONFLICTO` | El estado actual impide la operación (duplicado, transición inválida). | 409 |
| `NO_PROCESABLE` | La solicitud es válida pero incumple una regla de negocio. | 422 |
| `LIMITE_EXCEDIDO` | Se superó un límite de frecuencia/cuota. | 429 |
| `FALLO_INTERNO` (`ExcepcionInfraestructura`) | Fallo técnico no recuperable. | 500 |
| `NO_DISPONIBLE` (`ExcepcionInfraestructura`) | Dependencia externa caída o temporalmente inaccesible. | 503 |

Agregar una categoría nueva es un cambio de este documento, no solo de código.

##### Responsabilidad de cada capa

| Capa | Lanza | Captura | Nunca |
| --- | --- | --- | --- |
| `domain/` | Excepciones de su módulo que extienden `ExcepcionDominio`. | Solo para validar/parsear un valor propio (p. ej. un VO). | Importar `@nestjs/common`, fijar status, conocer Prisma. |
| `application/` | Excepciones de dominio, de aplicación o de puerto, con un `codigo` estable. | Solo cuando toma una decisión real: compensar, auditar el fallo, reintentar, contar duplicados. Si envuelve, lo hace con `cause`. | Lanzar `HttpException` o subclases; tablas `[status, mensaje]`; `catch` que "deja pasar HttpException y envuelve el resto". |
| `infrastructure/` | Excepciones de dominio o de puerto, traducidas desde el error técnico, **siempre con `cause`**. | Errores de la tecnología que integra (Prisma, S3, SMTP…) para traducirlos. | Lanzar `HttpException`; dejar escapar errores de Prisma sin traducir; validar reglas de negocio por excepción de BD como única defensa. |
| `presentation/` | `HttpException` de Nest solo desde guards, pipes y `ValidationPipe`. | Todo, mediante filtros. | Lógica de negocio en el filtro; filtros de módulo como `APP_FILTER`. |

##### Filtros

- Existe **un único filtro global** (`shared/presentation/filters`), registrado una sola vez en `main.ts` o `app.module.ts`. Traduce `ExcepcionDominio`/`ExcepcionInfraestructura` a status + cuerpo, deja que Nest resuelva las `HttpException` de guards/pipes, y para cualquier error desconocido responde 500 y lo registra con stack y `X-Request-Id`.
- Un módulo solo crea un filtro propio cuando su **contrato** exige un cuerpo distinto (p. ej. el contrato conversacional del chat, RF-37). Se aplica con `@UseFilters` en los controladores de ese contrato. **Nunca con `APP_FILTER`**, porque en Nest eso lo vuelve global para toda la aplicación.
- El status y el cuerpo que produce cada `codigo` están fijados en el contrato correspondiente (`CONTRATO_*`, RF o PR). Cambiar uno de ellos es un cambio de contrato y se trata como tal (sección 5).
- La composición del backend registra los serializadores de presentación de cada módulo. El filtro global usa la categoría para resolver el status y el serializador del contrato para construir el cuerpo. Las pruebas de caracterización comparan el texto del JSON y los encabezados pertinentes.

##### Ejemplo canónico

```ts
// shared/domain/exceptions/excepcion-dominio.ts
export abstract class ExcepcionDominio extends Error {
  abstract readonly tipo: TipoErrorDominio;
  constructor(mensaje: string, readonly codigo: string, readonly detalles?: unknown) {
    super(mensaje);
    this.name = new.target.name;
  }
}

// modules/cronograma/domain/exceptions/fechas-pausa-invalidas.exception.ts
export class FechasPausaInvalidasException extends ExcepcionDominio {
  readonly tipo = 'SOLICITUD_INVALIDA';
  constructor() {
    super('La fecha de fin de la pausa debe ser posterior a la de inicio.', 'FECHAS_PAUSA_INVALIDAS');
  }
}

// modules/administrativo/infrastructure/persistence/prisma-cohortes.repository.ts
} catch (error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
    throw new NombreCohorteDuplicadoException();
  throw new PersistenciaNoDisponibleException({ cause: error });
}

// application/: sin try/catch; presentation/: el filtro global traduce.
```

##### Checklist para revisión de PR

- [ ] Ningún archivo nuevo de `domain/`, `application/` o `infrastructure/` importa una excepción de `@nestjs/common`.
- [ ] La excepción nueva está en la ubicación que indica el árbol de decisión y extiende una base de `shared/`.
- [ ] Tiene un `codigo` estable en `MAYUSCULAS_CON_GUION_BAJO` y un `tipo` de la tabla de categorías.
- [ ] Todo error técnico traducido conserva `cause`.
- [ ] Cada `catch` nuevo en `application/` justifica qué decide; si solo relanza o envuelve, se elimina.
- [ ] Ningún filtro nuevo se registra con `APP_FILTER`.
- [ ] Los `*.spec.ts` verifican el `codigo`/clase lanzada; los e2e verifican status y cuerpo del contrato.

## 3. Fuente de verdad de los requisitos (RF)

Los **RF (Requisitos Funcionales) son siempre la fuente de verdad del proyecto**, por encima de este documento, del código y de cualquier spec individual.

Ubicación: `C:\Users\samue\Documents\USCO\Proyecto de grado\Requerimientos\Especificacion Requerimientos.xlsx`

Documentos relacionados en la misma carpeta:

- `Matriz de modulos.xlsx`
- `Matriz de requerimientos.xlsx`

Los RF están **abiertos a modificación**: si durante el desarrollo se detecta una inconsistencia, una oportunidad de mejora o un vacío, se puede (y se debe) abordar y proponer el ajuste correspondiente sobre ese archivo, en lugar de resolverlo únicamente en el código o en una spec sin dejarlo reflejado en la fuente de verdad.

## 4. Mapa de módulos

Según la matriz de módulos del proyecto:

| ID | Módulo | Tipo | Criticidad | MoSCoW | Depende de | Lo usan |
| --- | --- | --- | --- | --- | --- | --- |
| M-1 | Gestión de Usuario | Core | Alta | Must | n/a | M-2 a M-8 |
| M-2 | Diario | Integración | Baja | Must | M-1 | M-5, M-8 |
| M-3 | Chat | Core | Alta | Must | M-1, M-4 | M-5, M-8 |
| M-4 | Cronograma | Soporte | Alta | Must | M-1 | M-3, M-5, M-6, M-7 |
| M-5 | Seguimiento | Soporte | Alta | Should | M-1, M-2, M-3, M-4, M-6 | M-8 |
| M-6 | Gamificación/Storytelling | Integración | Baja | Could | M-1, M-4 | M-5 |
| M-7 | Notificación & EMA | Integración | Alta | Should | M-1, M-4 | M-8 |
| M-8 | Administrativo | Core | Alta | Must | M-1, M-2, M-3, M-5, M-7 | n/a |

Esta dependencia entre módulos condiciona el orden en que conviene especificar e implementar funcionalidades: un módulo no debería especificarse como si estuviera terminado si un módulo del que depende (columna "Depende de") todavía no tiene su contrato aprobado.

## 5. Principios de la metodología

1. **Contrato primero, archivo casi nunca.** No se escribe código de una funcionalidad nueva sin que exista un contrato claro (qué recibe, qué responde, qué reglas aplica) — pero ese contrato normalmente vive en el RF, en lo que el usuario describe/pega en el chat, o en el propio PR; **no** implica crear un `docs/CONTRATO_*.md` como paso previo. Ver sección 7.
2. **El RF es la fuente de verdad última.** Si el código y el RF difieren, se revisa primero si el RF necesita ajustarse (sección 3) antes de asumir que el código está mal. Los `CONTRATO_*.md` existentes son documentación de apoyo, no una capa adicional obligatoria entre el RF y el código.
3. **No proliferar `.md`.** El valor de documentar está en que alguien lo vaya a necesitar leer; si el contrato ya está claro en el RF, en el código o en la conversación, escribirlo de nuevo en un archivo aparte es trabajo que no se va a leer. Solo se crea un documento nuevo cuando el usuario lo pide explícitamente para ese caso.
4. **Cuando sí se crea una spec, trazabilidad obligatoria.** Si el usuario pide un contrato puntual, este referencia la(s) HU/RF de la que nace y, cuando exista, el PR/rama que la implementa.
5. **Cambios incrementales versionados por historia de git.** Si existe una spec y cambia su contrato, no se reescribe en silencio: se añade una sección de cambios o se marca `OBSOLETA` (sección 6) y se abre una nueva si el cambio es incompatible.

## 6. Ciclo de vida de una especificación

| Estado | Significado |
| --- | --- |
| `BORRADOR` | En discusión, puede cambiar de forma significativa. |
| `APROBADA` | Lista para implementar; cambios de contrato requieren registrar el motivo. |
| `IMPLEMENTADA` | El código en `develop`/`master` cumple la spec. Referencia el PR. |
| `OBSOLETA` | Reemplazada por otra spec o funcionalidad retirada. Se conserva por trazabilidad histórica, no se borra. |

## 7. Estructura de una spec (plantilla) — solo si el usuario la pide

**Por defecto no se crea ningún archivo nuevo en `docs/`.** Esta plantilla se usa únicamente cuando el usuario pide explícitamente un contrato para un caso puntual (p. ej. "esto sí amerita un contrato porque..."); no se propone proactivamente ni se usa como "paso 0" antes de implementar una HU. Fuera de ese pedido explícito, el contrato de una funcionalidad vive en el RF, en lo que el usuario describe/pega, o en el PR — no en un `.md` aparte.

Si el usuario la pide, se basa en el formato que ya usan los `CONTRATO_*` existentes:

```markdown
# <RF-xx / HU-xx> — <nombre corto de la funcionalidad>

## Estado
BORRADOR | APROBADA | IMPLEMENTADA | OBSOLETA

## Operación y acceso
- Verbo + ruta
- Rol(es) requeridos, autenticación, headers esperados
- Forma de la respuesta (envoltura, cache-control, etc.)

## Request
- Forma del payload, tabla de campos y tipos
- Reglas de validación

## Respuesta(s)
- Casos de éxito (con ejemplo JSON)
- Casos de error relevantes

## Configuración y validación
- Reglas de negocio, casos borde, compatibilidad con literales/formatos históricos

## Trazabilidad
- HU/RF de origen (según `Especificacion Requerimientos.xlsx`)
- PR / rama que implementa (cuando exista)
- Specs relacionadas o dependientes (incluyendo módulo(s) de la sección 4 involucrados)
```

No todas las secciones aplican a toda spec (p. ej. una regla de negocio interna sin endpoint propio no necesita "Operación y acceso"), pero **Estado** y **Trazabilidad** son obligatorias en toda spec nueva a partir de este documento.

## 8. Convención de nombres y ubicación

- Ubicación: `docs/`.
- Nombre: `CONTRATO_<HUxx|RFxx>_<NOMBRE_CORTO>.md`, mayúsculas con guion bajo, igual que los documentos existentes.
- Documentos que no son contratos de comportamiento sino decisiones técnicas (p. ej. `RF25B_DECISIONES_TECNICAS.md`) usan el sufijo `_DECISIONES_TECNICAS` y no siguen la plantilla de la sección 7.

## 9. Registro de especificaciones

Agrupado por módulo (sección 4). Los archivos **no** se mueven ni se fusionan — esta es solo la tabla índice de este documento, reorganizada para ubicar rápido qué existe por módulo. Un contrato que cruza dos módulos aparece una sola vez, bajo el módulo donde vive su endpoint principal, con nota del cruce.

### 9.1 M-3 · Chat

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| [`CONTRATO_HU03_CHAT_ADMIN.md`](CONTRATO_HU03_CHAT_ADMIN.md) | HU-03 | IMPLEMENTADA (asumido, por confirmar) | Pendiente de revisar contra este formato |
| [`CONTRATO_RF26_NODO_ACTUAL.md`](CONTRATO_RF26_NODO_ACTUAL.md) | RF-26 / RF-33 | IMPLEMENTADA (PR #47) | Cambio 2026-11-20: tipos de entrada canónicos e `idRecurso` (`feat/chat-rf26-entradas-canonicas`) |
| [`CONTRATO_RF27_RF28_RF29.md`](CONTRATO_RF27_RF28_RF29.md) | RF-27 / RF-27B / RF-28 / RF-29 | IMPLEMENTADA | Reglas vigentes; el request/response camelCase quedó OBSOLETO, rige el de RF-30 |
| [`CONTRATO_RF30_INTERACCIONES.md`](CONTRATO_RF30_INTERACCIONES.md) | RF-30 | IMPLEMENTADA (PR #59) | Contrato vigente de `POST /chat/sesiones/:id_sesion/respuestas` |
| [`CONTRATO_RF31_RF32_HISTORIAL.md`](CONTRATO_RF31_RF32_HISTORIAL.md) | RF-31 / RF-32 (con RF-30, RF-33) | Tareas #306 y #310 | `GET /chat/sesiones/{id_sesion}/historial` y recuperación con `POST /chat/sesiones/iniciar` |
| [`CONTRATO_RF37_ERRORES_CONVERSACIONALES.md`](CONTRATO_RF37_ERRORES_CONVERSACIONALES.md) | RF-37 | Tarea #314 | Filtro global, registro correlacionado y `POST /chat/errores-cliente` |
| [`CONTRATO_RF25_USABILIDAD_FLUJO.md`](CONTRATO_RF25_USABILIDAD_FLUJO.md) | RF-25 / RF-27B / RF-29 | BORRADOR (`feat/chat-usabilidad-flujo-rf25`) | Nodo final, transición por defecto `SIEMPRE`, avance implícito, captura con valor, transiciones afectadas |

### 9.2 M-3 · Chat × M-4 · Cronograma

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| [`CONTRATO_RF24_RITMO_CRONOGRAMA.md`](CONTRATO_RF24_RITMO_CRONOGRAMA.md) | RF-24 / RF-26 / RF-29 (con RF-22, RF-11) | IMPLEMENTADA (`feat/chat-usabilidad-flujo-rf25`) | Un nodo ligado a un contenido solo se responde cuando ese contenido ya empezó **en el cronograma del estudiante**. Cambio 2026-11-22: nodo → `id_contenido`; en M04, contenido único por cronograma. Cambio 2026-12-08, HU «Conversación del chat por unidad temporal» (`feat/chat-flujo-por-unidad-temporal`, back implementado, pendiente de PR): un flujo grupal publicado por unidad, nodos por día (`dia_unidad`) y contenidos con las fechas de su unidad; migración `20261208180000_chat_flujo_por_unidad_temporal`. Cambio 2026-12-10 (`feat/un-borrador-por-unidad`, pendiente de PR): a lo sumo un borrador por unidad (409 `BORRADOR_EXISTENTE_EN_UNIDAD` con `detalles.id_flujo`) y unidad obligatoria en los grupales nuevos (400 `UNIDAD_TEMPORAL_REQUERIDA`); migración `20261210180000_chat_un_borrador_por_unidad` |
| [`CONTRATO_HU_UNIDADES_TEMPORALES_CONTINUAS.md`](CONTRATO_HU_UNIDADES_TEMPORALES_CONTINUAS.md) | HU «Unidades temporales continuas» (RF-09..RF-24, RF-22B) | IMPLEMENTADA (`feat/cronograma-unidades-continuas`) | `fecha_fin` de la unidad es su último día (inclusivo); sin días libres entre unidades al activar y al editar o borrar en un cronograma activo (`UNIDADES_TEMPORALES_NO_CONTINUAS` 422); migración `20261205140000_unidades_temporales_fin_inclusivo`. Cambio 2026-12-10 (`fix/unidades-desde-activacion`, pendiente de PR): una unidad no empieza antes de la activación de su cronograma (`UNIDAD_ANTES_DE_ACTIVACION` 422) |
| Sin documento propio (contrato en el PR) | RF-09 / RF-20 (con M-06) · HU «Entregar `tiene_historia` a M-06 desde el servicio interno de M-04» | Implementada en `feat/m04-tiene-historia-servicio-interno`, pendiente de PR; e2e ejecutado contra la base de desarrollo/pruebas | Campo aditivo `tiene_historia` (boolean, obligatorio) en cada ítem de `GET /cronograma/interno/usuarios/:id_usuario/contenidos-vigentes` (credencial `GAMIF` ya autorizada), y por la misma entidad en `contenidos_vigentes` de `informacion-temporal` y en el listado administrativo de contenido vigente. Es la marca de la unidad temporal del contenido (`cronograma.unidades_temporales.tiene_historia`, RF-09/RF-20), leída con un `JOIN` en la misma consulta que `fn_contenido_vigente_usuario` (en `informacion-temporal`, `LEFT JOIN`); la función SQL no cambia. **Sin migración.** **Alcance:** la marca solo indica que la unidad debe tener una historia en M-06; no indica que exista un capítulo ni que esté publicado. El contenido de la historia (texto, escenario, accesorios) es propio de M-06 y vive en `gamificacion`: M-06 **no suma contenido de otros módulos** (imágenes, videos, textos, etc. de M-04) a su historia, y M-04 solo entrega la marca. Una unidad sin contenidos no aparece en este servicio, así que su marca no se entrega por esta ruta. Pruebas: specs de `prisma-contenido-vigente-usuario.repository`, de los casos de uso y e2e `test/cronograma/tiene-historia-servicio-interno.e2e-spec.ts` (unidad con y sin historia, marca que cambia, `informacion-temporal` y rechazo 403 de módulos no autorizados); requiere `CRONOGRAMA_HISTORIA_TEST_DATABASE_URL`. |

### 9.3 M-3 · Chat → M-5 · Seguimiento

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| [`CONTRATO_RF30B_TAXONOMIA_VARIABLES.md`](CONTRATO_RF30B_TAXONOMIA_VARIABLES.md) | RF-30B (provisional) / RF-27B / RF-30 / RF-53 | APROBADA (`feat/chat-taxonomia-variables-rf30b`) | Taxonomía versionada de variables, marca `contenido.variable` en el nodo, etiquetado en la transacción de RF-30 y `VariablesEtiquetadasPort` |
| [`CONTRATO_RF43_SOS_CRAVING.md`](CONTRATO_RF43_SOS_CRAVING.md) | RF-43 v2.0 (con RF-25, RF-31, RF-32, RF-39 y RF-63) | IMPLEMENTADA (PR #152) | Pregunta inicial de deseo 0–10 opcional dentro de los 60 s del SOS. El cierre emite `CHAT_SOS_ACTIVADO` v2.0 por el outbox de RF-39 con el nivel reportado o `null`. **HU #517** (`feat/chat-sos-admin-rf43`, pendiente de PR): el borrador de `POST /chat/admin/flujos-sos` nace con el nodo inicial; el flujo real lo publica psicología y el seed queda como respaldo donde ya había un administrativo y el tipo `MENSAJE`. |

### 9.4 M-3 · Chat → M-8 · Administrativo

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| [`CONTRATO_HU_TRAZABILIDAD_SESION.md`](CONTRATO_HU_TRAZABILIDAD_SESION.md) | HU por asignar (con RF-31, RF-38, RF-123, A7) | BORRADOR (`feat/chat-trazabilidad-sesion`; ampliación en `feat/m03-rf38-trazabilidad-admin-juan`) | Auditoría de solo lectura: `TrazabilidadPort`, `GET /chat/admin/sesiones/{id}/trazabilidad` (con contenido histórico verificable) y `GET /chat/admin/participantes/{codigo}/sesiones`, con seudónimo del participante; cada consulta HTTP se registra en la bitácora de RF-123. Cambio 2026-12-10: cohorte del participante (`feat/cohorte-del-participante`). Cambio 2026-12-10: modalidad de acceso individual `ABIERTA`/`POR_PERMISO` (`feat/administrativo-modalidad-acceso-individual`). |

### 9.5 M-8 · Administrativo

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| [`CONTRATO_RF123_BITACORA_AUDITORIA.md`](CONTRATO_RF123_BITACORA_AUDITORIA.md) | RF-123 | IMPLEMENTADA | `GET /administrativo/auditoria` paginado y auditado. Cambio 2026-11-30: actor visible en cada entrada (`actor`: rol y correo del personal; rol y seudónimo del estudiante) (`feat/administrativo-actor-bitacora-rf123`). Cambio 2026-12-01: toda escritura con sesión de cualquier módulo queda registrada (`REGISTRO`, `MODIFICACION`, `ELIMINACION`; interceptor global, sin cuerpo ni consulta) |
| [`CONTRATO_RF148_SOLO_LECTURA_PARTICIPANTES.md`](CONTRATO_RF148_SOLO_LECTURA_PARTICIPANTES.md) | RF-148 (con RF-123) | APROBADA (`feat/administrativo-solo-lectura-rf148`) | Bloqueo de escrituras sobre datos de participantes por el rol administrativo |
| [`CONTRATO_RF124_GESTION_COHORTES.md`](CONTRATO_RF124_GESTION_COHORTES.md) | RF-124 (con RF-19, RF-122 y RF-123) | APROBADA (`feat/administrativo-gestion-cohortes-rf124`) | Alta, edición y cambios de estado de cohortes con auditoría. Cambio 2026-12-05: el cronograma es exclusivo de una cohorte vigente y no puede ser el base (`CRONOGRAMA_YA_ASIGNADO_A_COHORTE` 409, `CRONOGRAMA_BASE_NO_ASIGNABLE` 422); `fecha_inicio_programa` solo cambia antes de que empiece el programa (`FECHA_INICIO_COHORTE_NO_EDITABLE` 409) y se propaga a los participantes activos; el programa dura lo mismo que la plantilla del cronograma (`FECHAS_COHORTE_NO_COINCIDEN_CRONOGRAMA` 422) y los rechazos nombran el cronograma y la cohorte (`feat/administrativo-cronograma-por-cohorte`) |
| [`CONTRATO_RF125_PARTICIPANTES_COHORTE.md`](CONTRATO_RF125_PARTICIPANTES_COHORTE.md) | RF-125 (con RF-19, RF-122, RF-123 y RF-124) | IMPLEMENTADA (`feat/administrativo-participantes-cohorte-rf125`) | Consulta seudonimizada, asignación y retiro de participantes con validación y auditoría. Cambio 2026-12-05: al pasar a ACTIVO, `cronogramas_usuario` toma el cronograma y la fecha de inicio de la cohorte en la misma transacción; al salir de ACTIVO vuelve al base desde `now()` (`CRONOGRAMA_BASE_NO_DISPONIBLE` 409 si no hay base activo). Las pausas del cronograma anterior que crucen el nuevo inicio quedan `ANULADA` (`feat/administrativo-cronograma-por-cohorte`) |
| [`CONTRATO_HU_CRONOGRAMA_POR_COHORTE.md`](CONTRATO_HU_CRONOGRAMA_POR_COHORTE.md) | HU «El cronograma se asocia a la cohorte» (con RF-124, RF-125 y RF-24) | IMPLEMENTADA e integrada (`feat/administrativo-cronograma-por-cohorte`; frontend `feat/administracion-cronograma-por-cohorte`), recorrido real verificado 2026-12-05 | Cruza M-4 Cronograma: un cronograma por cohorte vigente; sincronización de `cronogramas_usuario` por triggers; `PATCH /cronograma/usuarios/:id_usuario/asignar-cronograma` retirado (409 `ASIGNACION_POR_COHORTE`); `GET /cronograma/obtener-cronogramas` agrega `cohorte`, `inicioPlantilla` y `finPlantilla` junto a `esBase`; catálogo de errores con nombres concretos |
| [`CONTRATO_RF132_VISTA_AGREGADA_CONDUCTUAL.md`](CONTRATO_RF132_VISTA_AGREGADA_CONDUCTUAL.md) | RF-132 (con RF-78, RF-122, RF-123 y RF-124) | IMPLEMENTADA en M08, proveedor RF-78 pendiente | Consulta conductual agregada, respaldo y auditoría |
| [`CONTRATO_RF133_RF134_VISTAS_AGREGADAS.md`](CONTRATO_RF133_RF134_VISTAS_AGREGADAS.md) | RF-133 y RF-134 (con RF-117, RF-101, RF-122, RF-123 y RF-124) | IMPLEMENTADAS en M08, proveedores RF-117 y RF-101 pendientes | Vistas narrativa y de notificaciones con respaldo independiente |
| [`CONTRATO_RF140_DASHBOARD_PRINCIPAL.md`](CONTRATO_RF140_DASHBOARD_PRINCIPAL.md) | RF-140 (con RF-122 a RF-124 y RF-132 a RF-134) | IMPLEMENTADA en M08, proveedores reales e integración frontend pendientes | Panel agregado, fallos aislados, respaldos y auditoría |
| [`CONTRATO_RF135_RF143_FILTROS_COMPARACION.md`](CONTRATO_RF135_RF143_FILTROS_COMPARACION.md) | RF-135 y RF-143 (con RF-55, RF-78, RF-101, RF-117 y RF-123) | IMPLEMENTADAS en M08, proveedores de agregados pendientes | Filtros por fuente, consultas parciales y comparación agregada con protección de cohortes pequeñas |
| [`CONTRATO_RF141_EVOLUCION_TEMPORAL.md`](CONTRATO_RF141_EVOLUCION_TEMPORAL.md) | RF-141 (con RF-55, RF-78, RF-122, RF-123, RF-124 y RF-135) | IMPLEMENTADA en M08, proveedor temporal y filtros pendientes | Series por unidad con vacíos y auditoría |
| [`CONTRATO_RF144_EXPORTACION_CSV_COHORTE.md`](CONTRATO_RF144_EXPORTACION_CSV_COHORTE.md) | RF-144 (con RF-122 a RF-124, RF-132 y RF-134) | IMPLEMENTADA en M08, proveedores reales e integración frontend pendientes | Descarga agregada, lista blanca y auditoría síncrona |
| [`CONTRATO_HU336_PERMISOS_ACCESO_INDIVIDUAL.md`](CONTRATO_HU336_PERMISOS_ACCESO_INDIVIDUAL.md) | HU-336 / RF-04 (con RF-128 a RF-131 y RF-145) | IMPLEMENTADA (`feat/336-be-permisos-integracion`, pendiente de revisión) | Concesión, listado y revocación de permisos individuales; lista de beneficiarios; errores y límites conocidos. Cambio 2026-12-10: cohorte del participante (`feat/cohorte-del-participante`). |
| Sin documento propio (contrato en el PR) | RF-48 / RF-52 (con RF-123 y RF-155) | Ampliación implementada en `feat/m08-diario-admin-roles-filtros` (2026-12-07), pendiente de PR y de prueba real | `GET /admin/participantes/:codigo_participante/diario`, solo lectura y `Cache-Control: no-store`. **Acceso:** `ADMINISTRATIVO` o `COORDINADOR_PSI`, ambos con sesión `COMPLETA`; estudiante o sesión `LIMITADA` → 403 `ACCESO_DENEGADO` (se audita el intento `DENEGADA` con el código solo si es válido); sin sesión → 401. **Query:** `offset` (entero ≥ 0, por defecto 0) y `limit` (1–100, por defecto 20), más los opcionales y combinables `fecha_inicio` y `fecha_fin` (`YYYY-MM-DD` real del calendario, días de Colombia incluidos; se admite uno solo) y `codigo_estado` (formato del catálogo `^[A-Z][A-Z0-9_]{1,39}$` y existente en alguna versión de `diario.catalogo_estado_emocional`, como `listar_historial`). Una consulta solo con paginación responde igual que antes. **400** `{ status, codigo: 'PARAMETRO_INVALIDO', mensaje }` con texto fijo para la ruta, la paginación, una fecha inválida, `fecha_inicio > fecha_fin`, valores repetidos, tipos incorrectos, parámetros fuera del contrato o un estado inexistente; no se audita ni se lee el diario. **Fechas:** se comparan con `fecha_local` de la vista (columna generada `fecha_hora_registro AT TIME ZONE 'America/Bogota'`), en PostgreSQL y con parámetros, sin depender de la zona horaria de Node. **Orden y total:** `fecha_hora_registro DESC, id_entrada DESC` con `LIMIT/OFFSET`; `total` se cuenta con la misma condición filtrada en la misma transacción `RepeatableRead`. **Auditoría:** dentro de esa transacción, primero se identifica al participante, luego se registra `CONSULTA_DIARIO` síncrono y solo entonces se leen las entradas. El `detalle` conserva `codigo_participante`, `finalidad_acceso`, `tipo_contenido`, `modulo_origen`, `offset` y `limit`, y agrega siempre `fecha_inicio`, `fecha_fin` y `codigo_estado` (`null` = sin filtro), sin contenido ni datos personales. **Errores:** 404 `PARTICIPANTE_NO_DISPONIBLE` idéntico para participante inexistente y sin consentimiento vigente; 500 `ERROR_REGISTRO_AUDITORIA` si falla la auditoría obligatoria (no se lee el diario); 503 `DIARIO_CONSULTA_NO_DISPONIBLE` si falla la lectura tras auditar (se revierte y se registra `FALLIDA`). **Respuesta:** solo `codigo_participante`, `items`, `total`, `offset` y `limit`; cada ítem trae `id_entrada`, `estado_emocional`, `codigo_estado`, `nivel_deseo_consumo`, `deseo_no_seguro`, `fecha_hora_registro`, `contenido_texto` y `conteo_palabras`, nunca `id_usuario`, nombre, correo ni datos de sesión. Sin migración. **Verificado** con mocks: `diario-administrativo.http.spec.ts` y `prisma-diario-administrativo.repository.spec.ts`. **Pendiente:** `diario-administrativo.integration.spec.ts` (actualizada, requiere PostgreSQL local) y la prueba manual con la BD de desarrollo. |
| Sin documento propio (contrato en el PR) | HU «Ver la cohorte del participante» (con RF-124 y RF-125) | Backend implementado en `feat/cohorte-del-participante`, pendiente de PR; frontend pendiente | Campo aditivo `cohorte` (`null` sin membresía vigente; solo cohortes `ACTIVA`) en `GET /usuarios/buscar` y en el listado global de pausas (`{ idCohorte, nombreCohorte }`); y como `{ id_cohorte, nombre_cohorte }` en el listado de pausas por usuario, `cronograma-asignado`, `ubicaciones-temporales`, `informacion-temporal`, las dos consultas de trazabilidad del chat y el listado de permisos individuales. `contenidos-vigentes` no cambia: la pantalla toma la cohorte de `ubicaciones-temporales`. Puerto compartido `CohorteParticipantePort`, sin migración. |
| [`M08_DOMINIO_DECISIONES_TECNICAS.md`](M08_DOMINIO_DECISIONES_TECNICAS.md) | RF-123 a RF-148 (sin cambio de contrato) | N/A (decisión técnica) | Reorganización del dominio en `entities/enums/exceptions/results/value-objects` (`fix/RefactorizarModuloAdministrativo`); pendientes de la capa de aplicación listados en el documento |

### 9.6 Módulo por confirmar

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| [`CONTRATO_HU05_RF25C.md`](CONTRATO_HU05_RF25C.md) | HU-05 / RF-25C | IMPLEMENTADA (asumido, por confirmar) | Pendiente de revisar contra este formato |
| [`RF25B_DECISIONES_TECNICAS.md`](RF25B_DECISIONES_TECNICAS.md) | RF-25B | N/A (decisión técnica) | No es contrato de comportamiento |

### 9.7 M-2 · Diario

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| [`CONTRATO_HU395_DIARIO_REGISTRO.md`](CONTRATO_HU395_DIARIO_REGISTRO.md) | HU #395 (RF-40, RF-42, RF-44, RF-45, RF-103) | v0.1 borrador, pendiente de merge PR #106 | `GET /diario/configuracion`, `GET /diario/catalogos/estados-emocionales` y `POST /diario/entradas`. Documentado desde el SHA `e5359d76`; difiere del contrato de Taiga (ver su sección de diferencias). |
| Sin documento propio (contrato en el PR) | RF-41 (con RF-22 y RF-40) | IMPLEMENTADA (PR #111) | `GET /diario/guias`: guías = recursos `TEXTO` con destino `DIARIO` de la unidad temporal actual (puerto `GuiasDiarioPort` de cronograma), en orden de contenido y bloque, recortadas a `max_guias_visualizar`. Sin unidad o sin guías, o si falla el cronograma: 200 con `items: []` (opcionales). `tipo` siempre `PREGUNTA` hasta que el banco guarde el tipo. Sin consentimiento: 403 `DIARIO_CONSENTIMIENTO_NO_VIGENTE`. |
| Sin documento propio (contrato en el PR) | RF-47 / RF-48 (con RF-44, RF-52 y RF-155) | IMPLEMENTADA (PR #112) | `GET /diario/entradas` (base en `784fdc0`). Página con `pagina` (RF) u `offset` (lo usa el frontend), nunca ambos; `limit` se rechaza y el tamaño sale de `tamano_pagina` (`umbral_paginacion` = tamaño, así que con ≤ 20 entradas todo cabe en la página 1). Respuesta aditiva: `items`, `total`, `offset`, `limit`, `pagina`, `total_paginas`, `tiene_pagina_anterior`, `tiene_pagina_siguiente`. El titular lee su historial sin consentimiento vigente, en solo lectura (RF-52, A-112; se revierte la decisión del 2026-12-05). Errores con texto de RF-47: 400 `DIARIO_RANGO_FECHAS_INVALIDO`, `DIARIO_FILTRO_INVALIDO`, `DIARIO_CONSULTA_INVALIDA`; 403 `DIARIO_ACCESO_NO_PERMITIDO` (audita `INTENTO_ACCESO_AJENO` con `id_usuario` objetivo solo si es UUID y `detalle.modulo = M-02`); 500 `DIARIO_HISTORIAL_NO_DISPONIBLE`. Fechas en UTC (la conversión a UTC-5 es del frontend); filtros por día de Colombia (`fecha_local`). El filtro por estado solo ofrece vigentes (RF-155, A-097). |
| Sin documento propio (contrato en el PR) | RF-51 v1.4 (con RF-48, RF-50, RF-52 y RF-155) | Implementada en `feat/m02-51-datos-seguimiento-rf51`, pendiente de PR | Contrato estable M-02 → M-05 (`M02_DIARIO_v1.0`; agregar campos opcionales no cambia la versión). Acceso en proceso: `DatosDiarioSeguimientoPort` exportado por `DiarioModule` (M-05 lo inyecta; nunca lee tablas del diario). Adaptador HTTP interno `GET /internal/diario/usuarios/:id_usuario/seguimiento` (credencial de módulo `SEGUIM`) sobre el mismo caso de uso. Solicitud: `periodo_inicio`, `periodo_fin` (UTC-5), `categorias_solicitadas` (`DATOS_ESTRUCTURADOS`, `METRICAS_ACTIVIDAD`; por defecto ambas) y `unidad_temporal_referencia` (por defecto la unidad efectiva vigente hoy en Colombia). Respuesta: `id_usuario`, `periodo` (inicio/fin efectivos y `ajustado`), `marca_temporal_exposicion`, `integridad`, `categorias_retornadas`, `datos_estructurados` (sin `contenido_texto`; `estado_emocional`, `nivel_deseo_consumo`, `deseo_no_seguro`, `fecha_hora_registro`, ascendente) y `metricas_actividad` (`estado` `CALCULADAS`/`SIN_CALCULO_PREVIO`/`NO_DISPONIBLES`, rachas, días activos, `metricas_vigentes`, `entradas_sin_reflejo_en_metricas`, unidad de referencia, `metricas_semanales` del periodo e `indice_actividad_binaria`). Errores `{ status, codigo, mensaje }` con textos de RF-51: 400 `DIARIO_PERIODO_INVALIDO`, `DIARIO_CONSULTA_INVALIDA`, `DIARIO_UNIDAD_TEMPORAL_INVALIDA`; 403 `MODULO_NO_AUTORIZADO`, `DIARIO_CONSENTIMIENTO_NO_VIGENTE`; 404 `DIARIO_USUARIO_NO_ENCONTRADO`; 503 `DIARIO_SEGUIMIENTO_NO_DISPONIBLE`. Toda solicitud se audita (`EXPOSICION_SEGUIMIENTO`). Sin migración. **Cambio 2026-12-08 (HU #417):** si hoy (Colombia) no hay entradas, `racha_activa` se entrega en 0 aunque la fotografía sea anterior; no recalcula ni escribe. `metricas_vigentes` y `entradas_sin_reflejo_en_metricas` no cambian. |
| Sin documento propio (contenido en la migración) | RF-156 (con RF-49) | Implementada en `feat/m02-banco-palabras-rf156`, pendiente de PR | Banco de palabras v1: 14 por categoría, cada una reducida a un solo término desde el documento de psicología recibido el 2026-12-08 (adaptación por validar con psicología), con el mapeo por defecto de RF-49. Sin `peso`: psicología no lo definió, así que el tamaño es libre en el frontend. Migración de datos `20261208140000_diario_banco_palabras_v1`; un cambio futuro es una versión nueva. |

### 9.8 M-5 · Seguimiento

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| Sin documento propio (contrato en el PR) | RF-53 a RF-83 v2 (revisión 2026-11-30 y respuestas de psicología 2026-12-01; RF-83 fusionado en RF-56) | Esquema de BD en `feat/m05-esquema-seguimiento-rf53-rf83`, pendiente de PR; código TS pendiente | Migración `20261206120000_seguimiento_modulo_rf53_rf83`: esquema `seguimiento` (agregado a la lista de esquemas de `prisma-generate-schema.yml` y `prisma-pr-check.yml`). La BD garantiza la integridad (CHECK, inmutabilidad, idempotencia, máquinas de estado) y las fórmulas de RF-57..70 viven en TS, versionadas en `reglas_calculo` (RF-80). Repositorio consolidado (`sesiones_chat`, `variables_sesion` con PK `(id_interaccion, indice_elemento)` porque una multiselección aporta varios elementos, `entradas_diario` sin texto), una tabla tipada por indicador con trazabilidad (`version_regla`, `parametros_usados`, `referencia_datos_fuente`, `timestamp_calculo`), `parametros` (RF-79, 13 valores por defecto, control de concurrencia por valor esperado + historial), `dependencias_recalculo` (Anexo v2.1), `cola_recalculo`, `bitacora_recalculo` y funciones `fn_*` de consolidación, alertas (RF-63/68), recálculo, proceso programado (RF-75) y lectura por lote sin PII (RF-71/73/76/77/78). SQLSTATE: SG400, SG403, SG404, SG409, SG422. **Cambio 2026-12-15 (HU racha, RF-59 v2.3, `feat/seguimiento-racha-rf59`, pendiente de PR):** `GET /seguimiento/me/racha` (lee lo persistido), `RachaCalculador` puro, `InteraccionesUsuarioPort` (chat + diario; M-06 vacío) y `SenalesRachaPort.listarPendientes()` para M-07 (RF-159); la señal `RACHA_EN_PAUSA` solo se registra para la serie vigente con racha > 0 y no se duplica por datos tardíos; `EN_PAUSA` solo tras una ausencia. Migración de datos `20261216010000_seguimiento_regla_racha_rf59_v2_3` (regla vigente `RF-59_v2.3`), sin cambios de esquema. `CONSOLIDADO` sigue siendo provisional. **Cambio 2026-12-15 (HU progreso al cierre, RF-69/70/72/74, `feat/seguimiento-progreso-cierre-rf69-rf74`, pendiente de PR):** `CerrarUnidadTemporalUseCase` reemplaza al adaptador que no cerraba nada (`CierresUnidadPort.registrarDefinitivos(idUsuario, ahora)` ahora devuelve `{ cerradas, resultados }`; el motor anexa el detalle por unidad a `indicadores_procesados` de la bitácora RF-82). Por unidad terminada y en orden: marca `sin_participacion` (ninguna interacción de chat ni diario entre el inicio y el fin exactos, con fecha y hora, de la unidad para el usuario; `InteraccionesUsuarioPort`) → transacción cierre + puntaje (RF-69 v2.1) + nivel (RF-70 v1.3) → logros de cierre (RF-72 v1.3) → retroalimentación (RF-74 v1.2). Solo cierra con tendencia (RF-58) y adherencia (RF-67) DEFINITIVAS y se detiene en la primera unidad que no lo cumple. Cada paso es idempotente (`ON CONFLICT DO NOTHING`); la marca es inmutable. Una unidad sin participación conserva su adherencia definitiva 0.0, queda con puntaje 0.0 e `INICIAL` con la marca y no otorga logros al cierre. Dominio puro en `domain/progreso/` (`PuntajeProgresoCalculador`, `NivelProgresoClasificador`, `LogrosEvaluador`, `unidadSinParticipacion`). `EvaluarLogrosUseCase` es además calculador de `LOGROS` del motor: LOG-01 y LOG-04 se evalúan por evento y al cierre; LOG-02/03/05/06 solo al cierre; un logro se guarda una sola vez por estudiante. Endpoints (estudiante, `no-store`): `GET /seguimiento/me/logros` (`total_catalogo`, `total_alcanzados`, `logros[{codigo, nombre, descripcion, alcanzado, fecha_cumplimiento (día Colombia), condicion}]`; `condicion` solo si alcanzado) y `GET /seguimiento/me/cierres/ultimo` (404 `CIERRE_NO_ENCONTRADO` sin cierres). Migración `20261217000000_seguimiento_progreso_cierre_rf69_rf74`: `catalogo_logros.descripcion`, `puntajes_progreso.observacion_calculo`, `cierres_unidad.sin_participacion` y `fn_registrar_cierre_unidad(..., p_sin_participacion)`, `plantillas_retroalimentacion.provisional` con 5 textos provisionales (incluye `NO_CLASIFICABLE`, se retira su CHECK), versiones de reglas, `v_historial_progreso` (+`causa_nivel`, `sin_participacion`), `fn_unidades_cierre_incompleto` (el proceso diario también reintenta cierres con la cadena a medias) y `vista_cohorte.total_sin_participacion` (los no participantes no cuentan como `INICIAL` en la cohorte; en la consulta individual `nivel` es `null` con `sin_participacion: true`). Cambios aditivos: `DatosConductuales.total_sin_participacion` (M-08). Resumen «Mi progreso» (RF-73, RF-81): `GET /seguimiento/me/resumen` solo lee lo persistido (sin migración); consolida racha, tendencia, adherencia, estado emocional (etiquetas del catálogo `diario.catalogo_estado_emocional`, nunca el código), último puntaje/nivel y retroalimentación, con `disponible`, `estado_indicador` y `fecha_ultimo_calculo` por indicador; tendencia, adherencia y emoción son los de la unidad más reciente con dato; el usuario sale de la sesión y `Cache-Control: no-store`. Pendiente de psicología: textos definitivos de retroalimentación, pesos 0.4/0.4/0.2, tabla emocional y nombre de `CONSOLIDADO`. Único objeto en otro esquema: `trg_entradas_seguimiento_anonimizar` sobre `diario.entradas`. **Cambio 2026-12-15 (HU 505, exposición a M-08, RF-77/RF-128/RF-142/RF-145/RF-146/RF-147, `feat/seguimiento-exposicion-m08-rf77`, pendiente de PR):** `SeguimientoIndividualAdapter` (M-08) implementa las 6 operaciones de `SeguimientoIndividualPort` sobre `ConsultaSeguimientoParticipantesPort` (M-05, solo lectura de lo persistido, sin recalcular); el provider ya no usa el mock, que se elimina. Participantes por `codigo_participante`, sin `id_usuario`. Lotes (`indicadoresLote`, `alertasActivasLote`) en una sola consulta, omiten a quien no tiene datos. Sin datos: perfil e historial `null` (204 en M-08), listas `[]`, alerta inexistente o id no UUID `null`. `CONSOLIDADO` → `COMPLETADO`; `NO_CLASIFICABLE` y unidad sin participación → `null`; tendencia sin calcular → `NO_CALCULADA`; alerta sin `estado_senal` → `PENDIENTE`. **Escala de `tasa_adherencia` (hallazgo 5): fracción 0–1** (M-05 guarda 0–100 con un decimal; se divide entre 100 y se redondea a 4 decimales: 71.9 → `0.719`), la misma que valida M-08 en `adherencia_min`/`adherencia_max`; `craving_promedio` queda en la escala 1–5 de RF-103. Aditivo: `estados_indicadores` (RF-56). Sin migración. Pruebas: `seguimiento-individual.adapter.spec.ts` y `prisma-consulta-seguimiento-participantes.repository.spec.ts` (conteo de consultas por lote); el e2e `vista-cohorte-rf77-rf78` requiere `RF78_TEST_DATABASE_URL`. **Cambio 2026-12-20 (contadores de alertas del listado, RF-142 v1.1.0, `fix/listado-alertas-atendidas`, pendiente de PR):** cada alerta cuenta en un solo campo: `alertas_activas` (sin atender y vigente), `alertas_atendidas` (atendida en M-08 por RF-147, aunque después se resuelva) o el campo aditivo `alertas_resueltas` (resuelta sin atender; solo inactividad). `alertas_atendidas` informaba siempre 0 porque `indicadoresLote` descartaba las atendidas antes de clasificarlas; ahora las entrega, junto con las resueltas, en la lista aparte `alertas_cerradas`, en la misma consulta, y ya no omite a quien solo tiene esas (su ficha pasa de 204 a `alertas_activas` vacía). La regla vive en `categoriaAlerta` (dominio de M-08). Sin filtro ni orden por resueltas y sin migración. E2E `listado-alertas-rf142` requiere `RF142_TEST_DATABASE_URL`. **Cambio 2026-12-16 (HU 501, histórico del estudiante, RF-71/RF-76, `feat/seguimiento-historico-rf71-rf76`, pendiente de PR):** `GET /seguimiento/me/historico?indicador=&ultimas=` (estudiante, `no-store`; `indicador` ∈ `CONSUMO`, `ADHERENCIA`, `ESTADO_EMOCIONAL`, `CRAVING`, `PROGRESO`; `ultimas` 1–52, cuenta la unidad en curso). `HistorialProgresoService` (RF-71) lee en una consulta lo persistido de las unidades cerradas y de las abiertas ya iniciadas (puntaje, nivel, tendencia y adherencia DEFINITIVAS, craving, racha al cierre y alertas), reutilizable. Las cerradas de un cronograma anterior se conservan y van primero. Respuesta `{indicador, unidades[{id_unidad_temporal, orden_unidad, nombre_unidad, fecha_inicio_unidad, fecha_fin_unidad, valor, tipo_valor, estado, causa, mensaje}], mensaje}`. `valor`: adherencia y progreso 0–100 (M-08 usa 0–1 en adherencia), consumo = promedio de frecuencia (+`tendencia`), craving 1–5; `ESTADO_EMOCIONAL` no usa número (`valor: null`, `estados_predominantes` y `distribucion` con etiqueta y porcentaje); `PROGRESO` agrega `nivel` (null sin participación) y `sin_participacion`. La unidad en curso va `PROVISIONAL` con su mensaje; el progreso no tiene provisional (`NO_CALCULADA`, `UNIDAD_EN_CURSO`); una terminada sin cierre usa `CIERRE_PENDIENTE`. Sin histórico: `unidades: []` y mensaje de RF-76. Errores: 400 `INDICADOR_NO_VALIDO`/`PARAMETRO_INVALIDO`, 401, 403, 500 `ERROR_CONSULTA_HISTORICO`. Sin migración. El estado emocional por unidad requiere `SEGUIMIENTO_PERIODO_AGRUPACION_EMOCIONAL=POR_UNIDAD_CRONOGRAMA` (valor por defecto). E2E: `historico-rf71-rf76` requiere `RF71_TEST_DATABASE_URL`. |

### 9.9 M-7 · Notificación & EMA

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| [`CONTRATO_RF94_ENTREGA_PUSH.md`](CONTRATO_RF94_ENTREGA_PUSH.md) | RF-94 | BORRADOR (`feat/notificaciones-configuracion`) | Entrega Web Push (VAPID), suscripciones por dispositivo, reintentos con retroceso exponencial, TTL e idempotencia; cola técnica `envios_push`. **Envío sin transacción abierta (RF-94 v3.2, `fix/notificaciones-transaccion-envio`):** una transacción corta comprueba las reglas y lanza el push, y otra guarda el resultado; ninguna espera al proveedor. `despacho_iniciado_en` marca lo que está en camino: si pasan 5 minutos sin resultado, queda `FALLIDA` (`SERVICIO_PUSH_NO_DISPONIBLE`) y no se reenvía. La cola del motor y la de reintentos procesan como máximo 10 envíos a la vez cada una. |
| Sin documento propio (contrato en el PR) | RF-95 (con RF-94 y RF-172) | Implementado (`feat/notificaciones-historial-rf95`, PR #157) | Historial `notificaciones.historial` (estados `GENERADA`, `PENDIENTE`, `ENTREGADA`, `FALLIDA`, `EXPIRADA`, `NO_ENVIADA`, `CANCELADA`), catálogo de eventos, `GET /notificaciones/historial` y `POST /notificaciones/historial/:id/leida` (los tres roles; el usuario sale de la sesión) y aviso `NUEVO_ESTUDIANTE` al equipo. Migración `20261218120000_notificaciones_historial_rf95`. |
| Sin documento propio (contrato en el PR) | RF-06 / RF-172 (con RF-95 y RF-96) · evento `REGISTRO_COMPLETADO`, M-1 → M-7 | Implementado (RF-06: `feat/usuarios-aviso-registro-completado-rf06`, PR #161; RF-172, HU-25: `feat/notificaciones-aviso-nuevo-estudiante-rf172`) | Al confirmar el registro, M-1 guarda `REGISTRO_COMPLETO` y, fuera de la transacción, llama a `RegistroCompletadoPort.avisarRegistroCompletado({ id_evento_registro, id_usuario_estudiante, fecha_registro_completo })` (contrato en `shared/application/contracts/`). `id_evento_registro` es un UUID v5 derivado del usuario. `M07RegistroCompletadoAdapter` invoca `AvisarNuevoEstudianteUseCase`, exportado por `NotificacionesModule`; cualquier otro origen → 403 `ORIGEN_REGISTRO_NO_AUTORIZADO` (control interno, sin ruta HTTP). Respuesta `{ recibido: true }`, también ante un evento repetido. Si falla, el registro no se revierte y se anota en la bitácora técnica con el nombre, el `codigo` y el tipo de la causa, sin mensajes. El registro espera el aviso 5 segundos como máximo; después continúa y el aviso sigue en curso. Migración `20261218150000_notificaciones_recepcion_registro_completado_rf06` (tabla `notificaciones.registros_completados_recibidos`, reserva de 5 minutos). Sustituye al listener `AvisoNuevoEstudianteListener`. **Aviso (RF-172):** un envío por cada `ADMINISTRATIVO` o `COORDINADOR_PSI` con cuenta activa, con el texto «Nuevo estudiante ingresado al programa, con el código: {codigo_participante}», destino `PARTICIPANTES` y vigencia de 24 h desde `fecha_registro_completo`. Sin suscripción → `NO_ENVIADA` (`SUSCRIPCION_NO_REGISTRADA`); apagado → `NO_ENVIADA` (`OPT_OUT_ACTIVO`); el resultado del envío y de sus reintentos (RF-94) se refleja en el historial. Migración `20261219130000_notificaciones_destino_participantes_rf172` (destino y permisos de `brisa_app` sobre el seudónimo). E2E: `test/usuarios/registro-completado-rf06` requiere `RF06_TEST_DATABASE_URL`. La tarea de envíos concilia el historial de estos avisos: refleja el resultado final que no se hubiera guardado y, pasados 5 minutos sin envío, cierra `FALLIDA` (`SERVICIO_PUSH_NO_DISPONIBLE`). Los vencimientos se guardan como `TTL_SUPERADO`. **Limitación:** sin código de participante (RF-172 FA-5) no se registra `FALLIDA`, porque el historial no admite texto vacío; tampoco se reintenta, igual que si falla el registro del historial. |
| Sin documento propio (contrato en el chat y en el PR) | HU #582 «Activar o desactivar las notificaciones» · RF-96 v1.4 (con RF-94, RF-95, RF-171 y RF-172) | IMPLEMENTADA (`feat/notificaciones-preferencia-rf96`, PR #158; envíos en camino en `fix/notificaciones-transaccion-envio`) | `GET` y `PUT /notificaciones/preferencia` para `ESTUDIANTE`, `ADMINISTRATIVO` y `COORDINADOR_PSI`; el usuario sale de la sesión, `no-store`, CSRF en el `PUT`. `GET` → `{ activas, actualizado_en }` (`true` y `null` si nunca la cambió); `PUT { activas }` → `{ activas, actualizado_en, canceladas }`, idempotente. Al apagar, en una transacción: se guarda la preferencia, se agrega el cambio a su historial (no se elimina ni se altera nada) y lo `GENERADA` o `PENDIENTE` pasa a `CANCELADA`, también en `envios_push`. Lo que ya está en camino no se cancela ni cuenta en `canceladas`: queda `ENTREGADA` si el proveedor lo acepta y `CANCELADA`, sin reintento, si tocaba reintentar. Un evento con la preferencia apagada se registra `NO_ENVIADA`. Ambas con causa `OPT_OUT_ACTIVO`, sin consumir cupo, y no se reenvían al encender. El envío (RF-94) y el aviso de nuevo estudiante (RF-172) consultan la preferencia antes de actuar; con ella apagada, el integrante del equipo se omite sin afectar a los demás. No restringe módulos ni avisa al equipo, y no se confunde con RF-120, RF-168 ni la graduación (RF-171). Migración con la tabla de preferencia, su historial de cambios y el estado cancelado de `envios_push`. |
| Sin documento propio (contrato en la HU) | HU-07 · RF-90 (selección de mensaje) | Implementado (`feat/notificaciones-seleccionar-mensaje-rf90`, PR #172) | `SeleccionarMensajeUseCase`, operación interna de solo lectura exportada por `NotificacionesModule`. Filtra por tipo, franja y día, no repite lo entregado el día anterior (si eso deja sin candidatos, levanta solo esa restricción) y elige al azar. Sin candidatos devuelve `SIN_MENSAJE_DISPONIBLE`. Errores: `SELECCION_MENSAJE_INVALIDA` (400) y `BANCO_MENSAJES_NO_DISPONIBLE` (503). Migración `20261222120000_notificaciones_seleccion_mensaje_rf90`. E2E: `RF90_TEST_DATABASE_URL`. |
| Sin documento propio (contrato en la HU) | HU-08 · RF-87, RF-88, RF-89 y RF-97 (motor de envío) | Implementado (`feat/notificaciones-motor-envio-rf87-rf88-rf89-rf97`, PR #173); corrección de RF-88 (`pruebas/notificaciones-unitarias-motor`, PR #187) | `MotorEnvioNotificacionUseCase` (exportado) registra la solicitud en el historial y aplica preferencia, vigencia, franja, límite diario e intervalo mínimo antes de entregar por RF-94; la cola se procesa cada 15 s. Aún no tiene módulos productores que lo invoquen. La solicitud inválida usa `HISTORIAL_DATOS_INVALIDOS` (400); si la solicitud recién registrada no queda guardada, `SOLICITUD_MOTOR_NO_PERSISTIDA` (500). **Corrección RF-88:** si al cumplirse el intervalo ya no queda una franja vigente, la notificación termina `NO_ENVIADA` (`INTERVALO_MINIMO`), también cuando es un reintento. Migraciones `20261222130000_notificaciones_motor_envio_rf87_rf97` y `20261222135000_notificaciones_motor_entrega_segura`. E2E: `MOTOR_RF97_TEST_DATABASE_URL` (corre en cada PR, job de e2e de `prisma-pr-check.yml`). **Cupo lleno (RF-87 v1.3, RF-97):** la solicitud nueva sin cupo termina `NO_ENVIADA` (`LIMITE_DIARIO`); la que ya estaba en cola se mantiene para el día siguiente, sujeta a su vigencia. |
| Sin documento propio (contrato en la HU) | HU-22 · RF-171 v1.1 (silencio tras la graduación simbólica) | Implementado (`feat/notificaciones-silencio-graduacion-rf171-rf108`, PR #174; envíos en camino en `fix/notificaciones-transaccion-envio`) | M-6 avisa por `GraduacionSimbolicaPort` (`id_usuario`, `id_evento_graduacion`, `fecha_graduacion`; todavía sin caso de uso que lo invoque), sin ruta HTTP. Marca el silencio, cancela lo pendiente y excluye al graduado de los envíos programados. Lo que ya está en camino sigue la misma regla que en RF-96, con causa `GRADUACION_SIMBOLICA`; repetir el evento cierra lo que siga pendiente y devuelve el total registrado la primera vez. Errores: `ORIGEN_GRADUACION_NO_AUTORIZADO` (403), `EVENTO_GRADUACION_INVALIDO` y `DESTINATARIO_GRADUACION_INVALIDO` (400), `USUARIO_NO_ENCONTRADO` (404), `EVENTO_GRADUACION_AJENO` (409). Migraciones `20261222140000_notificaciones_silencio_graduacion_rf171` y `20261230120000_notificaciones_cancelacion_en_camino_rf171`. |
| Sin documento propio (contrato en la HU) | HU-09 · RF-161 (no interrumpir la intervención SOS) | Implementado (`feat/notificaciones-bloqueo-sos-rf161`, PR #177; puerto ajustado en PR #185 y #186) | M-7 consulta a M-3 por `EstadoSosPort` (ver 2.3.3): `consultar` antes de preparar el envío y `consultarExcluyendoActivacion` dentro de la transacción de entrega. Con SOS en curso, o si no se puede verificar, la notificación sigue `PENDIENTE` (`SOS_ACTIVO`) y se revisa cada 15 s. El bloqueo dura como máximo el parámetro `BLOQUEO_SOS_MAXIMO` (1 a 60 minutos; 60 por defecto). No aplica a los avisos al equipo (RF-172). Migración `20261222150000_notificaciones_bloqueo_sos_rf161`. |

### 9.10 M-6 · Gamificación y storytelling

| Documento | HU/RF | Estado | Notas |
| --- | --- | --- | --- |
| Sin documento propio (contrato en el chat y en el PR) | HU «Privacidad de mi historia» (HU-01 de M-06) · RF-118 v1.2.0 (con RF-02, RF-04 y RF-123) | Implementada en `feat/gamificacion-privacidad-rf118` (PR #176); sin prueba contra base de datos real | Reglas para las rutas de M-06 del estudiante (las de consulta de RF-119 las expone M-08; las del personal, ver RF-105). **Ruta del estudiante:** `@AccesoNarrativoEstudiante()` (sesión por cookie, no JWT; alcance `COMPLETA`; rol `ESTUDIANTE`; CSRF en toda escritura; `id_usuario` ajeno en ruta, consulta o cuerpo → 403). **Persistencia:** los repositorios con datos del estudiante extienden `PrismaDelEstudianteRepository`, aplican su filtro al final del `where` y lo prueban. **Errores** `{ statusCode, message }`: 403 recurso ajeno y 503 solo en M-06; el 401 es el común (`SESION_NO_ACTIVA`, RF-08). El acceso ajeno se registra con `AuditoriaAdministrativaPort` como `INTENTO_ACCESO_NO_AUTORIZADO`, `DENEGADA`, severidad `ALTA`. El permiso del personal sobre el perfil individual es el de RF-130 (M-08, modalidad `ABIERTA`/`POR_PERMISO`). Sin migración. **Límites:** el guard solo revisa el primer nivel del cuerpo; un recurso inexistente se registra igual que uno ajeno. **Pendiente:** ajustar en el Excel el RF-118 (mensajes de 401 y de permiso administrativo, y cookie en lugar de JWT). Pruebas: specs del módulo y e2e `test/gamificacion/privacidad-rf118.e2e-spec.ts`. |
| Sin documento propio (contrato en el chat y en el PR) | HU «Registro de cambios» (HU-02 de M-06) · RF-119 v1.2.0 (con RF-116, RF-118, RF-123 y RF-130) | Implementada en `feat/gamificacion-bitacora-rf119` (PR #178); e2e contra base de datos desechable; **sin prueba contra Redis real** | **Escritura:** M-06 publica `RegistroNarrativoPort.registrar(evento, solicitante?)` (8 tipos, estados con lista cerrada de campos, sin texto libre); no espera al almacenamiento. Cola BullMQ `bitacora-narrativa` sobre `AUDITORIA_REDIS_URL` (6 intentos, retroceso exponencial; los fallidos se conservan y se reencolan cada 5 minutos); sin Redis, inserción directa con reintentos en memoria. `gamificacion.bitacora` es de solo inserción (trigger) e idempotente por `id_evento`. Sin perfil narrativo activo el evento se descarta, salvo `DESACTIVACION_MODULO`, `GRADUACION_SIMBOLICA` y `GESTION_RECURSO_BRISA`; **el RF-119 del Excel no tiene esta excepción y debe ajustarse**. **Lectura:** M-06 publica `ConsultaBitacoraNarrativaPort` y M-08 expone `GET /admin/participantes/:codigo_participante/historial-narrativo` (permiso individual `PROGRESION_NARRATIVA`, auditado, `no-store`) y `GET /admin/narrativa/brisa/historial` (`COORDINADOR_PSI` o `ADMINISTRATIVO`); parámetros `tipo_evento`, `desde`, `hasta` (fecha, hora y zona), `offset`, `limit`. Sin migración. **Límites:** ninguna operación de M-06 emite eventos todavía; con Redis y base caídos a la vez, un reinicio pierde lo que quede en memoria (queda el identificador en el log). Quien emita debe saber que el perfil se comprueba después de la llamada. Pruebas: specs y e2e `test/gamificacion/bitacora-rf119.e2e-spec.ts` (requiere `GAMIFICACION_TEST_DATABASE_URL`). |
| Sin documento propio (contrato en el chat y en el PR) | HU «Estructura de la historia» (HU-03 de M-06) · RF-105 v1.2.0 (con RF-09, RF-139 y RF-121) | Implementada en `feat/gamificacion-estructura-rf105`, pendiente de PR; e2e contra base de datos desechable | **Rutas** (M-06, `ADMINISTRATIVO` y `COORDINADOR_PSI`, sesión completa y CSRF en escrituras): `POST`, `GET` `/admin/narrativa/estructura/capitulos`; `PATCH`, `DELETE` `.../capitulos/:id`; `PUT` `/admin/narrativa/estructura/fases/:id_fase/orden` con la fase completa. Van aparte de `/admin/narrativa/capitulos`, la fachada de contenido de M-08 (RF-139), que sigue sin proveedor: cuando M-06 implemente `ContenidoNarrativoPort` debe reutilizar `EstadoEstructuraService` y la política de estado. **Reglas:** orden único por fase (409); crear exige alguna unidad con historia en cualquier cronograma (422); estado calculado, sin guardar: `EN_USO` (completado por algún estudiante), `BLOQUEADO_PARA_EDICION` (semana asignada de un cronograma `ACTIVO`) o `DEFINIDO`; solo `DEFINIDO` se edita, mueve o elimina (409); con contenido o semana asignada no se elimina (409). Reordenar reparte los números que ya había y solo mueve a quien cambia. M-04 publica `UnidadesConHistoriaPort`. Sin migración. **Límites:** la comprobación del estado y la escritura no son atómicas frente a una activación o un completado simultáneos; se puede insertar un capítulo en un hueco anterior a uno completado; cambiar de fase el capítulo activo de un estudiante cambia la fase de su perfil; la validación contra el orden de las semanas queda para RF-121. **Pendiente:** con psicología, confirmar `BLOQUEADO_PARA_EDICION`, que el Excel no define. Pruebas: specs y e2e `test/gamificacion/estructura-rf105.e2e-spec.ts` (requiere `GAMIFICACION_TEST_DATABASE_URL` local). |

> Esta tabla se mantiene al día en esta misma sesión y en las siguientes: cada spec nueva o cambio de estado se refleja aquí.

## 10. Relación con código y pruebas

- Las pruebas e2e (`test/jest-*-e2e.json`) son la verificación ejecutable de una spec `APROBADA`/`IMPLEMENTADA`. Una spec sin prueba e2e asociada queda marcada como pendiente en su sección de Trazabilidad.
- Un PR que implementa una spec debe referenciarla explícitamente en su descripción, y debe seguir el flujo de ramas de la sección 2.1 (`feat/...` → PR a `develop` → evaluación en `test` → `master`).
- Si la spec implica cambios de base de datos, el PR correspondiente debe incluir la migración Prisma (sección 2.2), nunca una edición directa de `schema.prisma`.

## 11. Pendientes de esta sesión

- [ ] Confirmar estado real (`IMPLEMENTADA`/`APROBADA`) de cada documento en la tabla de la sección 9.
- [ ] Completar la columna "Módulo" de la sección 9 para los contratos marcados como "Por confirmar".
- [ ] Decidir si los contratos existentes se migran a la plantilla de la sección 7 o se dejan como están y solo las specs nuevas la siguen.
