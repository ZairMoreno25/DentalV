# Arquitectura y configuración inicial del backend de DentalV

S2-01 establece las herramientas, la estructura del proyecto y la configuración que implementarán S2-02 y S2-03. El backend será una API HTTP modular desplegable como un solo servicio. React y Vite seguirán en la raíz del repositorio. La API vivirá en `backend/` con su propio `package.json`, `package-lock.json` y `tsconfig.json`, para que su instalación y sus pruebas puedan ejecutarse por separado.

## Herramientas elegidas

| Área | Decisión | Razón |
| --- | --- | --- |
| API | Node.js 24 a partir de 24.12, TypeScript en modo estricto y Fastify 5 | Comparte la versión principal de Node del frontend. Fastify permite registrar módulos con sus rutas y validar entradas y respuestas mediante esquemas. [Guía de Fastify 5](https://fastify.dev/docs/v5.7.x/Guides/Migration-Guide-V5/) |
| Desarrollo y compilación | ESM con `NodeNext`, ejecución de TypeScript con Node 24 y compilación con `tsc` | `backend/package.json` declarará `"type": "module"`. En desarrollo se puede ejecutar el código fuente con Node. `tsc` comprueba tipos y emite JavaScript en `backend/dist/`. Usar imports relativos con extensión `.ts` junto con `rewriteRelativeImportExtensions`, `verbatimModuleSyntax` y `erasableSyntaxOnly` para compartir el código entre ambos modos. [TypeScript en Node.js 24](https://nodejs.org/docs/latest-v24.x/api/typescript.html) |
| Persistencia | PostgreSQL 18 y `pg` | PostgreSQL permite expresar las relaciones de empresa y sede con claves y restricciones. Usaremos un pool de conexiones por instancia de la API y consultas parametrizadas. Cuando una operación requiera una transacción, todas sus consultas usarán el mismo cliente. [Versiones de PostgreSQL](https://www.postgresql.org/support/versioning/) · [Pool de conexiones](https://node-postgres.com/features/pooling) · [Transacciones](https://node-postgres.com/features/transactions) |
| Migraciones | `node-pg-migrate` con archivos SQL versionados | El SQL permite revisar en el PR las claves, restricciones e índices. El ejecutor registrará las migraciones aplicadas en PostgreSQL, comprobará su orden y ejecutará el lote de migraciones pendientes en una transacción mientras sus operaciones lo permitan. [API de migraciones](https://salsita.github.io/node-pg-migrate/api) · [Archivos SQL](https://salsita.github.io/node-pg-migrate/migration-loading-strategies) |
| Pruebas | `node:test` y `Fastify.inject()` | Las pruebas HTTP pueden ejecutar solicitudes sin abrir un puerto. Las pruebas de persistencia usarán una instancia PostgreSQL dedicada a pruebas, con las mismas migraciones de desarrollo. [Pruebas con Fastify](https://fastify.dev/docs/latest/Guides/Testing/) |

## Estructura prevista

```text
backend/
  package.json
  package-lock.json
  tsconfig.json
  compose.yml
  .env.local.example
  .env.test.example
  src/
    app.ts                # Construye Fastify y registra los módulos
    server.ts             # Carga configuración e inicia el servidor HTTP
    config.ts             # Valida y convierte las variables de entorno
    db/pool.ts            # Gestiona el pool de PostgreSQL
    modules/health/       # Primera ruta HTTP
  db/
    migrations/           # Cambios del esquema en SQL
    seed/                 # Datos ficticios de desarrollo y pruebas
  scripts/
    migrate.ts            # Ejecuta migraciones contra el entorno seleccionado
    seed.ts               # Carga los datos ficticios de forma repetible
  test/
    unit/
    integration/
```

`src/app.ts` construirá la instancia de Fastify y podrá recibir configuración y dependencias desde las pruebas. Solo `src/server.ts` abrirá el puerto. En S2-02, `GET /api/health` devolverá `200` con `{"status":"ok"}`. Para ese primer arranque serán suficientes el entorno, la dirección y el puerto HTTP. S2-03 verificará por separado la conexión real a la base de datos. Cuando el frontend consuma la API, usará rutas relativas `/api` y Vite las redirigirá a `http://127.0.0.1:3001` en desarrollo.

Los módulos de negocio se crearán conforme se implementen. Las rutas validarán la solicitud, la lógica del módulo aplicará las reglas y el acceso a PostgreSQL quedará en consultas del propio módulo. Las operaciones sobre pacientes derivarán su empresa del contexto autenticado en el servidor. Cada consulta por identificador se limitará a esa empresa, aunque la ficha haya sido creada en otra sede.

## Empresas, sedes y acceso

El esquema `dentalv` distingue la identidad de la cuenta de su pertenencia a una empresa. `accounts` usa un correo único sin distinguir mayúsculas. `memberships` identifica cada pertenencia por `(company_id, account_id)` y `membership_roles` permite asociar varios roles a esa pertenencia. El catálogo `roles` incluye los códigos `administrator`, `dentist` y `receptionist`. Las credenciales y la autorización de solicitudes se incorporarán al implementar las sesiones.

Cada sede tiene un código único dentro de su empresa. En `site_assignments`, dos claves foráneas compuestas exigen que `(company_id, account_id)` corresponda a una membresía y que `(company_id, site_id)` corresponda a una sede. Así, una misma membresía puede tener varias sedes de su empresa. Para registrar una asignación en otra empresa se requiere una membresía propia en ella. [Claves foráneas de PostgreSQL](https://www.postgresql.org/docs/18/ddl-constraints.html#DDL-CONSTRAINTS-FK)

## Configuración local y de pruebas

El archivo Compose define un servicio `db`, basado en `postgres:18`, con un volumen nombrado montado en `/var/lib/postgresql`. El mismo archivo se ejecuta como `dentalv-dev` o `dentalv-test` para separar contenedores y volúmenes. Ambos puertos se publican en `127.0.0.1`. La API y las pruebas se ejecutan en el equipo anfitrión. [Proyectos de Docker Compose](https://docs.docker.com/compose/how-tos/project-name/) · [Imagen oficial de PostgreSQL](https://hub.docker.com/_/postgres?tab=description)

| Variable | `.env.local` | `.env.test` | Uso |
| --- | --- | --- | --- |
| `NODE_ENV` | `development` | `test` | Selecciona las reglas del entorno en Node. |
| `API_HOST` | `127.0.0.1` | Puede omitirse | Dirección para el servidor local. Las pruebas usan `inject()`. |
| `API_PORT` | `3001` | Puede omitirse | Puerto HTTP de desarrollo. Las pruebas no escuchan en un puerto. |
| `POSTGRES_DB` | `dentalv_dev` | `dentalv_test` | Base que inicializa el contenedor. |
| `POSTGRES_USER` | `dentalv_dev` | `dentalv_test` | Usuario local del contenedor. |
| `POSTGRES_PASSWORD` | `local-dev-only` | `local-test-only` | Contraseñas de ejemplo para los contenedores locales. |
| `POSTGRES_PORT` | `5432` | `5433` | Puerto del anfitrión que apunta al `5432` interno del contenedor. |
| `DATABASE_URL` | `postgresql://dentalv_dev:local-dev-only@127.0.0.1:5432/dentalv_dev` | `postgresql://dentalv_test:local-test-only@127.0.0.1:5433/dentalv_test` | Conexión que usan la API, las migraciones y la carga de datos. |

Las plantillas `.env.local.example` y `.env.test.example` contienen estos valores de ejemplo. Git ignora las copias `.env.local` y `.env.test`. Los comandos seleccionan el archivo del entorno explícitamente. La comprobación de conexión, la migración y la prueba de integración exigen que `NODE_ENV`, `POSTGRES_DB` y la base y el puerto de `DATABASE_URL` correspondan al entorno solicitado. Si la configuración falta o el destino es incorrecto, el script identifica la variable sin imprimir la URL ni sus credenciales.

## Comandos previstos desde la raíz del repositorio

| Tarea | Desarrollo | Pruebas |
| --- | --- | --- |
| Instalar dependencias del backend | `npm --prefix backend ci` | `npm --prefix backend ci` |
| Arrancar PostgreSQL | `docker compose -p dentalv-dev -f backend/compose.yml --env-file backend/.env.local up -d --wait db` | `docker compose -p dentalv-test -f backend/compose.yml --env-file backend/.env.test up -d --wait db` |
| Comprobar la conexión | `npm --prefix backend run db:check` | `npm --prefix backend run db:check:test` |
| Ejecutar migraciones | `npm --prefix backend run db:migrate` | `npm --prefix backend run db:migrate:test` |
| Cargar datos ficticios | `npm --prefix backend run db:seed` | `npm --prefix backend run db:seed:test` |
| Arrancar la API o ejecutar pruebas | `npm --prefix backend run dev` | `npm --prefix backend test` para pruebas sin base y `npm --prefix backend run test:integration` para pruebas con PostgreSQL |
| Compilar y arrancar JavaScript | `npm --prefix backend run build`, seguido de `npm --prefix backend start` con las variables del entorno configuradas | `npm --prefix backend run build` |

Las migraciones se ejecutan como un paso explícito previo a las pruebas o a un despliegue. Cada cambio de esquema se incorpora como una nueva migración. La carga ficticia se ejecuta después de migrar, en una transacción y únicamente sobre las bases locales de desarrollo o pruebas. Usa las claves existentes de empresa, sede, cuenta, membresía y asignación para conservar las filas que ya estén presentes.

## Secuencia de implementación

1. **S2-02.** Crear el paquete `backend/`, el arranque y la ruta `GET /api/health`. Probar el contrato HTTP mediante `inject()` y compilar con `tsc`.
2. **S2-03.** Incorporar Compose, las plantillas de entorno, la conexión a PostgreSQL y el ejecutor de migraciones. Demostrar que las dos instancias funcionan en paralelo y que el script de pruebas se detiene si recibe la URL de desarrollo.
3. **S2-04 a S2-06.** Aplicar el modelo de empresas, sedes y membresías, cargar los datos ficticios y validar el arranque desde una base vacía.
