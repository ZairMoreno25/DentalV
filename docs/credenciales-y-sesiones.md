# Credenciales y sesiones de DentalV

S3-01 define el almacenamiento y el ciclo de vida que usarán el inicio y el cierre de sesión. Las migraciones amplían el esquema del sprint 2 y mantienen las cuentas, empresas, sedes y asignaciones existentes.

## Credenciales

Cada cuenta puede tener una credencial en `dentalv.account_credentials`. La tabla guarda el hash y la fecha de actualización. El alta de una cuenta y la habilitación de su acceso son operaciones distintas, por lo que las cuentas preexistentes pueden conservarse mientras se les prepara una credencial.

El hash usa `scrypt` de Node.js, con `N=32768`, `r=8`, `p=3`, una sal aleatoria de 16 bytes por credencial y un resultado de 32 bytes. El formato guarda el algoritmo, los parámetros, la sal y el resultado. El inicio de sesión deriva el hash de la contraseña recibida y compara los bytes en tiempo constante. [Almacenamiento de contraseñas según OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

## Sesiones

| Decisión | Comportamiento de la API |
| --- | --- |
| Emisión | Tras validar una cuenta activa, el servidor genera un token opaco con 32 bytes de aleatoriedad criptográfica. Entrega su representación Base64URL al navegador y guarda únicamente el resumen SHA-256 de los bytes originales en `dentalv.sessions`. |
| Transporte | El navegador recibe el token en la cookie `dentalv_session`, con `HttpOnly`, `SameSite=Lax`, `Path=/` y `Secure` bajo HTTPS. Las rutas que cambian estado comprobarán que el origen corresponda a la aplicación. |
| Expiración | La sesión tiene una vigencia máxima de ocho horas a partir de su creación. El servidor comprueba la fecha de expiración en cada solicitud protegida. |
| Revocación | Cerrar sesión registra `revoked_at` y limpia la cookie. Una sesión revocada o expirada recibe `401` al intentar acceder a una ruta protegida. Una cuenta inactiva también pierde acceso, aunque su sesión siga dentro de su vigencia. |
| Empresa y sede | La sesión empieza sin sede seleccionada. Si se selecciona una, PostgreSQL exige que la cuenta tenga una membresía en esa empresa y que la sede pertenezca a la misma empresa. La API vuelve a comprobar el estado, los roles y la asignación aplicable en cada ruta que requiere un contexto. |

La base contiene los datos de sesión del servidor. El token de la cookie sirve únicamente para encontrar la sesión por su huella. [Gestión de sesiones según OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

## Rutas de acceso

Configura `DATABASE_URL` con una base migrada para habilitar las rutas. `AUTH_WEB_ORIGIN` indica el origen exacto que puede iniciar, cerrar y cambiar el contexto de las sesiones o administrar usuarios. En local el valor predeterminado es `http://localhost:5173`. En producción se requiere un origen HTTPS. Envía el encabezado `Origin` correspondiente en las solicitudes de escritura.

| Ruta | Contrato |
| --- | --- |
| `POST /api/auth/login` | Recibe `email` y `password` como JSON. Devuelve `200` con `account` (`id`, `email`, `name`) y `expiresAt`, y emite la cookie. Credenciales inválidas y cuentas inactivas reciben el mismo `401`. El límite es de diez solicitudes por minuto por IP y proceso. |
| `GET /api/auth/session` | Lee la cookie y devuelve `200` con los datos de la sesión vigente. Una cookie ausente, una sesión caducada o revocada y una cuenta inactiva reciben `401`. |
| `POST /api/auth/logout` | Revoca la sesión vigente asociada a la cookie, limpia la cookie y devuelve `204`. Repetir la operación conserva ese resultado. |
| `GET /api/auth/contexts` | Devuelve `{ "contexts": [...] }` con las empresas, sedes y roles disponibles para la cuenta. Una sesión inválida recibe `401`. |
| `POST /api/auth/context` | Recibe `companyId` y `siteId` como UUID. Guarda la selección y devuelve el contexto si la cuenta puede operar allí. Una selección fuera de su alcance recibe `403` y se conserva la selección anterior. |
| `GET /api/auth/context` | Devuelve el contexto seleccionado con `companyId`, `companyName`, `siteId`, `siteName` y `roles`. Una sesión válida sin contexto autorizado recibe `403`. |

Administración puede operar en las sedes activas de la empresa que administra. Recepción y odontología necesitan una asignación activa a la sede. Cuando una cuenta tiene varios roles, el contexto devuelve los roles aplicables a la sede elegida. Las rutas protegidas pueden exigir un rol específico y consultan los permisos vigentes en PostgreSQL antes de permitir la operación.

Si la cuenta está vinculada a un perfil profesional, el rol efectivo de Odontología requiere además que el perfil y su asignación profesional en la sede estén activos. Los demás roles se evalúan por sus propias reglas. Las cuentas sin perfil vinculado mantienen el acceso de cuenta por sede. [Directorio de dentistas y acceso por sede](directorio-de-dentistas.md#vínculo-con-la-cuenta-y-acceso-por-sede)

## Administración de usuarios

Estas rutas requieren una sesión con el rol `administrator` en el contexto seleccionado. La empresa se toma de ese contexto y se aplica a todas las consultas y escrituras. Un identificador de cuenta fuera de la empresa devuelve `404`. Una sesión inválida devuelve `401` y una sesión sin el rol o contexto requerido devuelve `403`.

| Ruta | Contrato |
| --- | --- |
| `GET /api/users` | Lista las cuentas con membresía en la empresa seleccionada, incluidas las membresías inactivas. Acepta `limit` de 1 a 100, con valor predeterminado 25, y `offset`, con valor predeterminado 0. |
| `GET /api/users/:accountId` | Devuelve el identificador, correo, nombre, estado de la cuenta, estado de la membresía y roles en la empresa seleccionada. |
| `POST /api/users` | Recibe `email`, `name`, `password` y `roles`. Crea la cuenta, su credencial y su membresía con los roles indicados en una sola transacción. Devuelve `201`. Un correo ya registrado devuelve `409` con un mensaje genérico. |
| `PUT /api/users/:accountId/roles` | Recibe `{ "roles": [...] }` y reemplaza los roles de la membresía seleccionada. La lista exige al menos uno de `administrator`, `dentist` o `receptionist`. |
| `PATCH /api/users/:accountId/membership` | Recibe `{ "isActive": true }` o `{ "isActive": false }`. Cambia el estado de la membresía en la empresa seleccionada. Las solicitudes posteriores comprueban el estado vigente. |

El alta pide una contraseña de al menos 16 caracteres y hasta 1024 bytes UTF-8. La API almacena su hash. Los cambios de roles y de estado conservan la cuenta, sus asignaciones de sede y las membresías de otras empresas. Para operar como recepción u odontología, la nueva cuenta requiere su asignación a una sede activa.

## Preparar las cuentas ficticias

Después de levantar PostgreSQL de pruebas y ejecutar las migraciones, usa PowerShell 7 desde la raíz del repositorio. El comando carga las cuentas ficticias y crea las credenciales que falten. Puedes usar la misma contraseña ficticia para esas cuentas porque viven únicamente en la base local `dentalv_test`. Una segunda ejecución conserva los hashes existentes.

```powershell
$env:DENTALV_DEMO_PASSWORD = Read-Host 'Contraseña ficticia de al menos 16 caracteres' -MaskInput
try {
  npm --prefix backend run db:seed:credentials:test
} finally {
  Remove-Item Env:DENTALV_DEMO_PASSWORD -ErrorAction SilentlyContinue
}
```

El comando recibe la contraseña mediante el entorno del proceso. El repositorio contiene el procedimiento y las identidades ficticias, y deja la contraseña a cargo de quien prepare su base de pruebas.

## Verificación de S3-01

En PostgreSQL 18.7 se aplicaron las cinco migraciones desde una base vacía y se actualizó otra que ya contenía las tres migraciones y los datos ficticios del sprint 2. La actualización conservó las filas y los identificadores de empresas, sedes, cuentas, membresías, roles asignados y asignaciones a sedes.

En ambas bases, la carga creó cinco credenciales con sales distintas. Una segunda carga preservó los hashes originales. También se comprobaron la caducidad y revocación de una sesión y el rechazo de contextos incompletos o con una sede de otra empresa. Pasaron las cinco pruebas unitarias y las cuatro pruebas de integración.

## Verificación de S3-02

Con PostgreSQL 18.7, las pruebas confirmaron el rechazo de contraseñas incorrectas, cuentas desconocidas e inactivas, sesiones expiradas y sesiones revocadas. También comprobaron el origen autorizado, el límite de intentos y que PostgreSQL recibe la huella del token. Con la API compilada, se repitió el flujo por HTTP. El inicio y la consulta devolvieron `200`, el cierre devolvió `204` y una nueva consulta con la cookie revocada devolvió `401`.

## Verificación de S3-03

Con una base vacía de PostgreSQL 18.7, se aplicaron las migraciones y se cargaron las cuentas ficticias. Las pruebas comprobaron que recepción y odontología operan en sus sedes asignadas y que administración puede operar en distintas sedes de su empresa. También comprobaron el rechazo de cruces entre empresas y de solicitudes después de retirar la asignación, desactivar la membresía, retirar el rol o cerrar la sesión.

Con la API compilada y la cuenta ficticia de recepción de Norte, se permitió seleccionar Norte. Centro y Sur recibieron `403`, y la selección de Norte se conservó. Pasaron las cinco pruebas unitarias y las trece verificaciones de integración.

## Verificación de S3-04

Con PostgreSQL 18.7 se comprobó el alta, la consulta, el cambio de roles y la desactivación con la API compilada por HTTP. Recepción recibió `403` y las consultas y escrituras de administración dirigidas a usuarios de otra empresa recibieron `404`.

La prueba de integración también comprobó que cambiar roles o desactivar una membresía de una cuenta con acceso a dos empresas conserva los roles y el acceso de la otra empresa. Pasaron las cinco pruebas unitarias y las diecisiete verificaciones de integración.

## Verificación de S3-05

Sprint 3 cerrado. Se repitió el ensayo con PostgreSQL 18.7 nativo en Windows. Se comprobó que la base estaba vacía, se aplicaron las cinco migraciones y se prepararon las cinco cuentas ficticias. Compilaron el frontend y el backend. Pasaron las cinco pruebas unitarias y las diecisiete verificaciones de integración.

Por HTTP, con la API compilada, se comprobó el inicio, la consulta y el cierre de sesión, la selección de sedes y el alta, consulta y cambio de rol de una cuenta. Desactivar su membresía bloqueó la siguiente solicitud protegida, reactivarla devolvió el acceso y cerrar sesión hizo que la cookie anterior recibiera `401`.

Recepción pudo operar desde su sede y recibió `403` al intentar cambiar a una sede o empresa fuera de su alcance. La administración de una empresa recibió `404` al consultar un usuario ajeno, cambiarle los roles o desactivar su membresía. El listado se mantuvo limitado a la empresa seleccionada.

## Arranque del sprint 4

**Objetivo.** Recepción da de alta a un paciente en Norte y recupera desde Centro la misma ficha administrativa, con el mismo identificador y la sede de alta intacta. Una cuenta de Sur, que pertenece a otra empresa, queda fuera del acceso. [Especificación y criterios de aceptación](flujo-alta-y-busqueda-de-pacientes.md)

1. **Migración de pacientes.** Modelar la ficha administrativa a nivel de empresa. Guardar sede de alta, cuenta registradora y fecha. Aplicar una relación que garantice que la sede de alta pertenece a la empresa del paciente.
2. **API de alta.** Usar `requireOperatingContext` con los permisos de administración y recepción. Obtener empresa, sede y cuenta de la sesión autorizada. Validar los campos y buscar posibles duplicados en la misma empresa antes de guardar.
3. **API de búsqueda y ficha.** Buscar por nombre o identificador dentro de la empresa del contexto actual. Aplicar la lista de campos acordada para cada vista y responder `404` ante un identificador ajeno o inexistente.
4. **Pantalla y pruebas.** Conectar la pantalla de Pacientes y probar con las cuentas ficticias de Norte, Centro y Sur. El caso de cierre es completar el alta en Norte, recuperar la misma ficha en Centro y comprobar el aislamiento desde Sur mediante la búsqueda y el acceso directo.
