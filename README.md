# DentalV

Aplicación web para gestionar pacientes, historiales clínicos, dentistas y sedes de una cadena de clínicas dentales.

## Requisitos

- Node.js 24 con npm. Los pasos de esta guía se verificaron con Node.js `24.22.3` y npm `11.4.2`.

Ejecuta los comandos desde la raíz del repositorio, donde se encuentran `package.json` y `package-lock.json`. La pantalla de Historiales usa datos de muestra. Pacientes requiere la API y PostgreSQL.

## Instalar dependencias

```sh
npm ci
```

Este comando instala las versiones fijadas en `package-lock.json`.

## Arrancar en desarrollo

```sh
npm run dev
```

Abre la URL que muestra Vite en la terminal, normalmente `http://localhost:5173`. La página inicial redirige a `/historiales`. Para detener el servidor, pulsa `Ctrl+C`.

## Compilar y previsualizar

```sh
npm run build
```

El comando comprueba los tipos con TypeScript y genera los archivos de producción en `dist/`. Para probar esa compilación en local, ejecuta:

```sh
npm run preview
```

Abre la URL de previsualización que muestra Vite, normalmente `http://localhost:4173`.

## API de desarrollo

Con Node.js 24.12 o posterior dentro de la serie 24, instala las dependencias del backend y arranca la API desde la raíz del repositorio.

```sh
npm --prefix backend ci
npm --prefix backend run dev
```

`GET http://127.0.0.1:3001/api/health` devuelve `200` con `{"status":"ok"}`. Puedes cambiar la dirección y el puerto mediante `API_HOST` y `API_PORT`. La API inicial arranca sin PostgreSQL.

Para probar y compilar el backend, ejecuta los siguientes comandos.

```sh
npm --prefix backend test
npm --prefix backend run build
```

Para servir el JavaScript compilado, detén el servidor de desarrollo y ejecuta `npm --prefix backend start`.

## PostgreSQL para desarrollo y pruebas

Desde la raíz del repositorio, con Docker y el complemento Docker Compose disponibles, crea los archivos locales a partir de las plantillas. En PowerShell, estos comandos conservan cualquier configuración existente.

```powershell
if (-not (Test-Path backend/.env.local)) { Copy-Item backend/.env.local.example backend/.env.local }
if (-not (Test-Path backend/.env.test)) { Copy-Item backend/.env.test.example backend/.env.test }
```

**Desarrollo** usa `dentalv_dev` en el puerto `5432`.

```sh
docker compose -p dentalv-dev -f backend/compose.yml --env-file backend/.env.local up -d --wait db
npm --prefix backend run db:check
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
```

**Pruebas** usa `dentalv_test` en el puerto `5433`, con su propio contenedor y volumen.

```sh
docker compose -p dentalv-test -f backend/compose.yml --env-file backend/.env.test up -d --wait db
npm --prefix backend run db:check:test
npm --prefix backend run db:migrate:test
npm --prefix backend run db:seed:test
npm --prefix backend run test:integration
```

La primera ejecución de cada proyecto con un volumen nuevo crea una base vacía. Las migraciones crean el esquema `dentalv` y registran su ejecución. Al repetirlas, se aplican únicamente los cambios pendientes. Si cambias un puerto, actualiza `POSTGRES_PORT` y el puerto de `DATABASE_URL` en el mismo archivo.

La carga ficticia agrega **Dental Demo Norte y Centro**, con las sedes Norte y Centro, y **Dental Demo Sur**, con la sede Sur. Puedes repetirla para completar los registros faltantes. Los registros existentes conservan sus identificadores y sus datos.

| Cuenta ficticia | Rol | Ámbito |
| --- | --- | --- |
| `recepcion.norte@dentalv.test` | Recepción | Norte |
| `recepcion.centro@dentalv.test` | Recepción | Centro |
| `administracion@dentalv.test` | Administración | Empresa Norte y Centro |
| `odontologia.norte@dentalv.test` | Odontología | Norte |
| `recepcion.sur@dentalv.test` | Recepción | Sur |
| `administracion.sur@dentalv.test` | Administración | Empresa Sur |

Si necesitas asignar credenciales a esas cuentas en la base local de pruebas, sigue la [guía de credenciales ficticias](docs/credenciales-y-sesiones.md#preparar-las-cuentas-ficticias).

## Probar Pacientes entre sedes

Con la base de pruebas migrada y las credenciales ficticias preparadas, arranca la API usando esa base. Si ya tienes una API de desarrollo en el puerto `3001`, detenla primero.

```sh
npm --prefix backend run build
node --env-file=backend/.env.test backend/dist/server.js
```

En otra terminal, ejecuta `npm run dev` y abre `http://localhost:5173/pacientes`. Inicia sesión como recepción de Norte, elige Norte y registra un paciente. En una ventana privada, entra como recepción de Centro, elige Centro, busca al paciente por nombre o identificador y abre la ficha. Verifica que el identificador y la sede de alta coincidan con los de Norte.

Desde Centro, usa **Editar ficha** para corregir los datos. Para probar la inactivación, inicia sesión como Administración, elige Centro y confirma **Inactivar paciente**. En la búsqueda de Norte o Centro, elige **Inactivos** en el filtro **Estado** para volver a abrir la ficha en modo de lectura.

Vite reenvía `/api` a `http://127.0.0.1:3001` en desarrollo y previsualización. Si la API usa otra dirección, indica `DENTALV_API_URL` en el entorno de Vite. Si cambias el host o el puerto del frontend, ajusta `AUTH_WEB_ORIGIN` de la API para que coincida con el origen exacto del navegador. Para `npm run preview` en el puerto predeterminado, usa `http://localhost:4173`.

## Documentación funcional

- [Primera entrega de pacientes entre sedes](docs/flujo-alta-y-busqueda-de-pacientes.md)
- [Cierre del sprint 1](docs/sprint-1.md)
- [Tareas y dependencias del sprint 2](docs/sprint-2.md)
- [Credenciales y sesiones](docs/credenciales-y-sesiones.md)
- [Cierre del sprint 4 y arranque propuesto del sprint 5](docs/sprint-4.md)
- [Plan semanal del sprint 5](docs/sprint-5.md)
- [Plan semanal del sprint 6](docs/sprint-6.md)
