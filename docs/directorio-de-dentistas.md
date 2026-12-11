# S6-01 · Directorio de dentistas y asignaciones por sede

El perfil profesional pertenece a una empresa y tiene un UUID propio. Un dentista puede figurar en Norte y Centro mediante dos asignaciones al mismo perfil. El estado del perfil y el estado de cada asignación se gestionan por separado.

## Perfil profesional

| Campo de la API | Regla |
| --- | --- |
| `id` | UUID generado por el servidor. Permanece fijo. |
| `givenNames`, `firstLastName` | Nombres y primer apellido obligatorios. De 1 a 120 caracteres por campo tras quitar espacios sobrantes. |
| `secondLastName`, `specialty` | Segundo apellido y especialidad opcionales. Hasta 120 caracteres por campo. |
| `licenseNumber` | Cédula profesional opcional. Texto de hasta 40 caracteres que conserva ceros iniciales. |
| `phone`, `email` | Contacto profesional opcional. El teléfono se guarda con `+` y de 8 a 15 dígitos tras quitar espacios y guiones. El correo admite hasta 254 caracteres y debe tener formato válido. |
| `status` | `active` o `inactive`. El alta comienza en `active`. Cambiar este estado conserva las asignaciones y el vínculo con la cuenta. |
| `createdAt` | Fecha de alta del servidor en ISO 8601. Permanece fija. |
| `accountId` | UUID opcional de una cuenta vinculada. `null` representa un perfil independiente. La cuenta se vincula mediante su propia acción. |

La empresa se obtiene del contexto de la sesión y permanece fija. Los campos de texto opcionales aceptan `null`, que borra el dato. Los campos omitidos en una edición conservan su valor. El nombre completo se calcula a partir de los nombres y apellidos. Las credenciales se administran en el módulo de Usuarios.

## Permisos por rol

| Acción | Administración | Recepción | Odontología |
| --- | --- | --- | --- |
| Listar y abrir perfiles de la empresa | Sí, activos e inactivos | Sí, perfiles activos y su información operativa | Solo su propio perfil vinculado, mediante la ruta `/me` |
| Consultar teléfono, correo, cédula y estados de todas las asignaciones | Sí, en su empresa | Solo nombre, especialidad, estado del profesional y sedes activas en el directorio | Sí, los datos de su propio perfil |
| Crear y editar perfiles profesionales o cambiar su estado | Sí | No | No |
| Vincular una cuenta | Sí | No | No |
| Crear, inactivar o reactivar una asignación por sede | Sí | No | No |

Cada permiso se aplica dentro de la empresa seleccionada y desde una sede de operación autorizada. Administración puede gestionar otras sedes de su empresa desde su contexto activo. Una cuenta con varios roles conserva los permisos vigentes de cada uno. En el directorio general, el permiso administrativo habilita también la vista administrativa del detalle.

## Vínculo con la cuenta y acceso por sede

1. **Perfil independiente.** Administración puede registrar y asignar a sedes un perfil sin cuenta. Luego puede vincular una cuenta existente, activa y con una membresía activa que tenga el rol `dentist` en la misma empresa. Cada cuenta se vincula a un solo perfil por empresa.
2. **Vínculo estable.** El primer vínculo fija la cuenta del perfil en esta entrega. Repetirlo con la misma cuenta devuelve el perfil vigente. Intentar sustituirla devuelve un conflicto. Si la cuenta se desactiva o pierde la membresía, el perfil, sus asignaciones y su vínculo se conservan.
3. **Asignación profesional.** Cada combinación de empresa, dentista y sede tiene un único registro con estado `active` o `inactive`. Se puede activar una asignación en una sede activa de la misma empresa y reactivar la misma relación. Inactivar una asignación conserva su registro y el estado de las demás sedes. Inactivar el perfil conserva sus asignaciones y deja al profesional fuera de las sedes disponibles mientras el perfil esté inactivo.
4. **Autorización de la cuenta vinculada.** El rol efectivo de Odontología requiere la [autorización de acceso vigente](credenciales-y-sesiones.md#rutas-de-acceso), incluido `site_assignments`, junto con un perfil activo y su asignación profesional activa en la sede actual. Vincular un perfil o asignarlo a una sede deja los permisos de cuenta a cargo de la configuración de acceso. Inactivar una asignación profesional retira solo el permiso efectivo de Odontología en esa sede. Si la cuenta también tiene un rol vigente de Recepción o Administración en esa sede, conserva ese rol. Las cuentas de Odontología que todavía carecen de perfil vinculado conservan el acceso del sprint 5.

## Contrato de la API

Las rutas requieren cookie de sesión y usan `Cache-Control: no-store`. Las escrituras exigen JSON, el `Origin` autorizado y `X-DentalV-Expected-Site` con el UUID de la sede de operación que muestra la pantalla. El encabezado se compara con la sede de la sesión. En `PUT /sites/:siteId`, el parámetro identifica la sede de destino dentro de la empresa. Cualquier empresa, sede de operación o dato de alta enviado como parte del cuerpo se rechaza. El campo `accountId` solo se admite en la acción de vinculación y el estado del perfil se cambia mediante `PATCH`.

| Método y ruta | Entrada y respuesta exitosa |
| --- | --- |
| `GET /api/dentists` | Administración y Recepción. Admite `q` opcional para nombre parcial sin distinción de caso ni acentos, `siteId` opcional para filtrar por una asignación activa en esa sede, `status` con valor por defecto `active`, `limit` de 1 a 100 con valor por defecto 25 y `offset` no negativo con valor por defecto 0. Acepta `inactive` para Administración y devuelve `403` si Recepción solicita ese filtro. Devuelve `200` con `{ "dentists": [...], "limit": 25, "offset": 0 }`, ordenado por nombre normalizado y UUID. |
| `GET /api/dentists/:dentistId` | Devuelve `200` con la ficha administrativa o la vista operativa, según el rol. Recepción accede a perfiles activos. |
| `GET /api/dentists/sites` | Administración y Recepción. Devuelve `200` con `{ "sites": [...] }` para llenar el filtro y el selector de asignación. Cada entrada incluye `id` y `name` de una sede activa de la empresa actual. |
| `GET /api/dentists/me` | Con el rol efectivo de Odontología, devuelve `200` con el perfil propio vinculado en la empresa actual. Una cuenta sin perfil vinculado recibe `404`. |
| `POST /api/dentists` | Solo Administración. Acepta nombres, apellidos y datos profesionales o de contacto editables. Devuelve `201` con la ficha administrativa activa y `accountId: null`. |
| `PATCH /api/dentists/:dentistId` | Solo Administración. Acepta al menos un campo editable del perfil, incluido `status`. Devuelve `200` con la ficha actualizada. |
| `PUT /api/dentists/:dentistId/account` | Solo Administración. Recibe `{ "accountId": "<uuid>" }` y devuelve `200` con la ficha vinculada. Repetir el mismo vínculo conserva el resultado. |
| `PUT /api/dentists/:dentistId/sites/:siteId` | Solo Administración. Recibe `{ "status": "active" }` o `{ "status": "inactive" }` y devuelve `200` con la ficha actualizada. Activar crea o reactiva una única relación. Inactivar cambia una relación existente. Repetir cualquiera de las dos operaciones conserva la misma relación. |

**Representaciones.** El resumen del directorio y el detalle para Recepción devuelven `id`, `fullName`, `specialty`, `status` y `activeSites`, con `id` y `name` por sede. `activeSites` requiere perfil, sede y asignación activos. El detalle de Administración y el propio de Odontología añaden los campos del perfil y `siteAssignments`, con `siteId`, `siteName`, `siteActive` y `status` de cada relación. Los filtros de sede se aplican al estado de la relación y de la sede. Así, Administración puede identificar un perfil globalmente inactivo que conserva una asignación marcada como activa. Las credenciales quedan fuera de todas las representaciones.

| Respuesta | Cuándo se devuelve |
| --- | --- |
| `400` | UUID, parámetro, encabezado de sede requerido o JSON inválidos, campos desconocidos o edición vacía. Para errores de datos, devuelve `message` y `fieldErrors` por campo. |
| `401` | Sesión ausente, vencida o revocada, o cuenta inactiva. |
| `403` | Origen, sede de operación o rol sin autorización. También al intentar enviar campos fijos o de control en una escritura. |
| `404` | Perfil, sede o cuenta inexistente o fuera de la empresa. La respuesta es la misma para un identificador ajeno o inexistente del mismo recurso. También aplica al perfil inactivo consultado por Recepción y a la inactivación de una asignación inexistente. |
| `409 ACCOUNT_NOT_ELIGIBLE` | Se intenta crear un vínculo con una cuenta de la empresa cuya cuenta o membresía está inactiva o carece del rol `dentist`. |
| `409 ACCOUNT_ALREADY_LINKED` | La cuenta ya está vinculada a otro perfil de esa empresa. |
| `409 PROFILE_ALREADY_LINKED` | El perfil ya está vinculado a una cuenta diferente. |
| `409 SITE_INACTIVE` | Se intenta activar una asignación en una sede inactiva de la empresa. |

Las respuestas de error incluyen `message`. Los conflictos incluyen además `code`. Para una cuenta con permiso sobre la acción, buscar el recurso dentro de su empresa antes de evaluar su estado, vínculo o asignaciones. Un vínculo ya existente con la misma cuenta devuelve `200`, aunque después se haya inactivado la cuenta. Las escrituras rechazadas conservan la ficha y sus relaciones.

## Criterios de aceptación

**Datos de prueba.** Norte y Centro pertenecen a la empresa A. Sur pertenece a la empresa B. Usar las cuentas ficticias de Administración y Recepción de ambas empresas. Para verificar el vínculo, preparar en A una cuenta con rol `dentist` y acceso vigente de cuenta a Norte y Centro y otra cuenta con roles de Odontología y Recepción en Centro. Usar un perfil propio en B para comparar acciones permitidas y denegadas.

| Caso | Resultado esperado |
| --- | --- |
| **CA-01 · Registrar y consultar el perfil.** Administración registra una dentista ficticia en A, primero sin cuenta. | `201`, UUID estable, estado activo y `accountId: null`. La búsqueda por nombre y la ficha devuelven el mismo perfil. Nombres vacíos o datos de contacto inválidos reciben `400`. |
| **CA-02 · Asignar dos sedes.** Administración asigna la dentista a Norte y Centro y repite la asignación de Centro. | Los dos filtros devuelven el mismo UUID. Hay un perfil y una relación por sede. El segundo `PUT` conserva la relación de Centro. |
| **CA-03 · Inactivar una sede.** Administración inactiva Centro y repite la acción. | La ficha conserva las relaciones de Norte y Centro. Centro deja de mostrarla en su filtro de asignaciones activas y Norte sigue mostrándola. El perfil permanece activo. La reasignación a Centro reactiva la misma relación. |
| **CA-04 · Vincular una cuenta válida.** Administración vincula la cuenta de Odontología de A. Intenta usar la misma cuenta para otro perfil y sustituir la cuenta en el primero. | El primer vínculo y su repetición devuelven `200`. Los dos intentos de cambio devuelven el `409` correspondiente. Una cuenta de A sin rol de Odontología devuelve `409 ACCOUNT_NOT_ELIGIBLE`. Una cuenta de Sur devuelve `404`. |
| **CA-05 · Verificar los permisos de sede.** La cuenta vinculada en A opera en Norte y Centro. Administración inactiva su asignación profesional en Centro. | La API deja de conceder el rol de Odontología en Centro, incluso en una sesión con Centro seleccionado. Norte sigue autorizado. Una cuenta con ambos roles conserva Recepción en Centro. Una asignación profesional activa tampoco habilita el rol si falta el acceso de la cuenta a la sede. |
| **CA-06 · Verificar permisos y datos.** Recepción consulta el directorio e intenta editar o asignar. Odontología consulta su perfil y solicita el de otro dentista. | Recepción recibe la vista operativa y `403` en las escrituras. Odontología abre su propia ficha mediante `/me`; solicitar directamente una ficha ajena con ese único rol devuelve `403`. Administración puede consultar y corregir los datos profesionales de su empresa. |
| **CA-07 · Aislar Sur.** Administración de Sur busca el perfil de A, prueba su UUID directo e intenta editar, vincular o asignar. Administración de A usa una sede de B como destino. | La búsqueda de Sur excluye el perfil de A. Las acciones por UUID ajeno y la sede ajena devuelven `404` y conservan los datos. La operación equivalente con un perfil y una sede de Sur funciona. |
| **CA-08 · Conservar historial y accesos previos.** Administración inactiva el perfil completo o desactiva su cuenta vinculada. Repetir el recorrido tras actualizar una base del sprint 5. | El perfil, el vínculo y las asignaciones se conservan. La autorización efectiva de Odontología refleja el estado vigente. Los pacientes y las cuentas sin perfil vinculado conservan el comportamiento anterior. |
