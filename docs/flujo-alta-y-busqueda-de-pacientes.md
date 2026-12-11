# Primera entrega de pacientes entre sedes

Recepción puede registrar a un paciente en una sede y recuperar su ficha desde otra sede de la misma empresa. Ambas sedes consultan el mismo registro administrativo. La sede de alta queda guardada como parte del historial del registro.

## Alcance

- **Pantalla de Pacientes.** Buscar por identificador exacto o por parte del nombre, abrir la ficha administrativa y registrar un paciente. La búsqueda por nombre ignora mayúsculas, acentos y espacios sobrantes. Si no hay coincidencias, la pantalla ofrece iniciar el alta.
- **Datos de alta.** Nombres y primer apellido son obligatorios. Segundo apellido, fecha de nacimiento, teléfono y correo son opcionales. Cuando se capturan, el servidor valida que la fecha exista y no sea futura, que el correo tenga un formato válido y que el teléfono use un `+` seguido de 8 a 15 dígitos, después de quitar espacios y guiones.
- **Datos por vista.** La búsqueda muestra identificador, nombre completo y sede de alta. La ficha añade la fecha de alta y, si se capturaron, la fecha de nacimiento, el teléfono y el correo. El servidor conserva también la empresa y el usuario que registró el alta para trazabilidad.
- **Entregas posteriores.** Edición e inactivación de pacientes, captura de sexo, domicilio y CURP, fusión de fichas, agenda y expediente clínico.

Para implementar y probar este alcance se necesitan empresas y sedes activas, además de cuentas con roles y asignaciones que el servidor pueda verificar.

## Matriz de permisos

Cada columna considera una cuenta activa con un único rol. El dentista podrá consultar los datos administrativos necesarios en el futuro, según las reglas del flujo de atención. En esta entrega, el módulo administrativo de Pacientes se habilita a recepción y administración.

| Acción | Recepción | Administración | Odontología |
| --- | --- | --- | --- |
| Registrar en la sede desde la que opera | Sí, en una sede activa a la que está asignada | Sí, en una sede activa de la empresa que administra | No con este rol |
| Buscar pacientes y abrir su ficha administrativa | Sí, dentro de su empresa y desde una sede autorizada | Sí, dentro de la empresa que administra y desde una de sus sedes activas | No en esta entrega |
| Recuperar una ficha creada en otra sede de la misma empresa | Sí, con los mismos campos administrativos | Sí, con los mismos campos administrativos | No en esta entrega |
| Revisar coincidencias y confirmar el alta de una persona distinta | Sí, con el mismo permiso y contexto que para el alta | Sí, con el mismo permiso y contexto que para el alta | No con este rol |
| Consultar o registrar fichas de otra empresa desde el contexto actual | No | No | No |
| Consultar o modificar información clínica desde este flujo | Fuera del flujo | Fuera del flujo | Fuera del flujo |

El servidor valida la cuenta, el rol, la empresa y la sede de operación en cada solicitud. Toma la empresa y la sede de alta del contexto autorizado. Un valor enviado por el formulario no concede permisos. Recepción en Centro puede consultar pacientes de Norte aunque su cuenta esté asignada únicamente a Centro. Ese acceso administrativo no le concede permiso para registrar altas en nombre de Norte.

La pantalla envía `X-DentalV-Expected-Site` en las solicitudes de pacientes. Si otra pestaña cambió la sede de la sesión, la API devuelve `403` y la pantalla actualiza la sede activa. El encabezado es una comprobación de coincidencia con la sesión autorizada.

## Recorrido y posibles duplicados

1. Recepción de **Norte** busca a **Alex Prueba** antes de registrar el alta. Si encuentra la ficha correcta, la abre y termina el recorrido.
2. Si hace falta el alta, recepción captura los datos. Al guardar, el servidor busca coincidencias en la empresa activa. Marca una posible coincidencia cuando los nombres y el primer apellido normalizados son iguales y la fecha de nacimiento coincide o falta en alguna ficha.
3. Si aparece un aviso, recepción puede abrir la ficha existente. Si comprueba que es otra persona, confirma expresamente el alta y el sistema registra esa confirmación junto con el usuario y la fecha. Abrir el aviso por sí solo no guarda una ficha.
4. Si se crea la ficha, el servidor genera el identificador interno y registra la sede, el usuario y la fecha de alta. La confirmación muestra el identificador a recepción.
5. Recepción de **Centro** encuentra la ficha por nombre o identificador. La ficha conserva su identificador y la sede Norte. Abrirla desde Centro no registra una atención ni cambia el origen.

## Contrato de la API de pacientes

Las rutas requerirán la cookie de sesión, un contexto de empresa y sede autorizado y el rol `administrator` o `receptionist`. La empresa de la sesión delimitará las consultas. Para el alta, el servidor guardará también la sede activa y la cuenta autenticada. El `POST` exigirá el encabezado `Origin` configurado para DentalV.

| Ruta | Entrada | Resultado esperado |
| --- | --- | --- |
| `POST /api/patients` | JSON con `givenNames` y `firstLastName`. Admite `secondLastName`, `birthDate`, `phone` y `email` como campos opcionales. | `201` con la ficha. `400` con errores por campo si los datos son inválidos. `409` con las coincidencias cuando hace falta una confirmación. |
| `GET /api/patients?q=alex` | `q` obligatorio y con contenido después de quitar los espacios sobrantes. Un UUID completo busca por identificador exacto. Cualquier otro término busca por parte del nombre, ignorando acentos, mayúsculas y espacios sobrantes. `limit` admite de 1 a 100 y vale 25 por defecto. `offset` es un entero no negativo y vale 0 por defecto. | `200` con `{ "patients": [...], "limit": 25, "offset": 0 }`. Cada resultado contiene `id`, `fullName` y `registrationSite` con `id` y `name`. Sin coincidencias, `patients` es `[]`. Una consulta inválida devuelve `400`. |
| `GET /api/patients/:patientId` | UUID de la ficha. | `200` con la ficha. `404` con `{"message":"Paciente no encontrado"}` tanto para un identificador de otra empresa como para uno inexistente. |

La ficha incluye `id`, `fullName`, `registrationSite`, `givenNames`, `firstLastName`, `secondLastName`, `birthDate`, `phone`, `email` y `createdAt`. Los campos opcionales ausentes se devuelven como `null`. `createdAt` se devuelve en ISO 8601 y `birthDate` como `YYYY-MM-DD`. La empresa y la cuenta registradora quedan en PostgreSQL para trazabilidad. La búsqueda y la ficha conservan la sede original en todas las consultas.

En el alta, los nombres y apellidos admiten hasta 120 caracteres por campo. Los obligatorios deben tener contenido al quitar los espacios sobrantes. La fecha de nacimiento debe ser válida y no futura. El teléfono se guarda con `+` y entre 8 y 15 dígitos después de quitar espacios y guiones. El correo debe tener formato válido y hasta 254 caracteres. La respuesta de validación usa `fieldErrors` para indicar los campos que deben corregirse, por ejemplo `{"message":"Datos del paciente inválidos","fieldErrors":{"birthDate":"Indica una fecha válida"}}`.

El aviso `409` devuelve `code: "POSSIBLE_DUPLICATE"` y `candidates` con la misma forma de los resultados de búsqueda. Recepción puede abrir una coincidencia mediante `GET /api/patients/:patientId`. Para confirmar que se trata de otra persona, reenvía el alta con `confirmDistinctFrom`, una lista de los UUID revisados. El servidor vuelve a calcular las coincidencias dentro de la empresa. Si la lista cambió, devuelve el aviso actualizado. La confirmación guarda la hora de PostgreSQL junto con la cuenta registradora del alta.

Una sesión inválida recibe `401`. Una cuenta sin el contexto o rol requerido recibe `403`. Enviar `companyId`, `siteId`, `registrationSiteId` o `createdByAccountId` en el alta también devuelve `403`. Si la solicitud se rechaza, no se crea una ficha.

## Criterios de aceptación

Usar dos empresas ficticias. La primera tiene las sedes **Norte** y **Centro**, con una cuenta de recepción asignada únicamente a cada sede, una cuenta administrativa y una cuenta con solo el rol de dentista. La segunda tiene **Sur**, con su propia cuenta de recepción. Usar datos ficticios y guardar el identificador generado en el alta para las pruebas siguientes.

| Caso | Resultado esperado |
| --- | --- |
| 1. Alta mínima desde Norte con `Alex Prueba` | Se crea una sola ficha. La respuesta incluye el identificador y el registro conserva la empresa, la sede Norte, el usuario y la fecha de alta. |
| 2. Búsqueda desde Centro por `alex`, `ÁLEX PRUEBA` y por el identificador exacto | Las tres búsquedas recuperan la misma ficha. Al abrirla conserva el identificador y la sede Norte. Solo existe un registro y la consulta no registra una atención en Centro. |
| 3. Búsqueda sin coincidencias dentro de la empresa | Se muestra un resultado vacío y la opción de registrar al paciente. |
| 4. Alta en Centro con nombres, primer apellido y fecha de nacimiento coincidentes, o con fecha ausente | Se avisa antes de guardar. Elegir la ficha existente abre el registro de Norte y el número de fichas permanece igual. |
| 5. Dos personas distintas con coincidencia de datos | El aviso exige confirmación expresa. Tras confirmarla se crea una segunda ficha con otro identificador y se conserva constancia de quién confirmó y cuándo. |
| 6. Alta con un campo obligatorio vacío, fecha futura o inválida, correo inválido o teléfono inválido | Cada solicitud indica qué campo debe corregirse y deja intacto el número de fichas. |
| 7. Búsqueda y acceso directo desde Sur con el nombre e identificador del paciente de Norte | La ficha no aparece en los resultados. El acceso directo responde `404` con el mismo resultado que para un identificador inexistente. Los avisos de duplicado de Sur también se limitan a su empresa. |
| 8. Recepción de Centro envía Norte como sede de alta o intenta indicar otra empresa | La API rechaza la operación y no crea registros en ninguno de los contextos. |
| 9. Cuenta sin sesión válida, inactiva o con asignación de sede revocada | La API bloquea las consultas y el alta, incluso si la cuenta ya tenía abierta la pantalla. |
| 10. Administración autorizada consulta la ficha y registra un paciente desde una sede de su empresa | Puede completar ambas acciones. Un dentista con únicamente ese rol recibe una denegación al intentar las mismas solicitudes del módulo administrativo. |
| 11. Recepción registra una ficha con fecha de nacimiento, teléfono y correo válidos, y luego consulta la búsqueda y el detalle | La ficha conserva los datos capturados. Cada respuesta de la API contiene únicamente los campos definidos para esa vista. |

La entrega se considera lista cuando pasan los casos de API, incluidos los de acceso por identificador y contexto alterado, y se completa en el navegador el recorrido Norte → Centro con las dos cuentas de recepción.

## Verificación de S4-01

La [migración](../backend/db/migrations/1797379200000_create_patients.sql) crea `dentalv.patients`. Dos claves foráneas compuestas vinculan la empresa del paciente con su sede de alta y con la membresía de la cuenta registradora.

En PostgreSQL 18.7 se aplicaron las seis migraciones desde una base vacía. En otra base, se partió de las cinco migraciones del sprint 3 con sus datos ficticios, credenciales y una sesión con sede seleccionada. Solo se aplicó la migración de pacientes y las filas preexistentes conservaron su contenido.

En ambas bases, una ficha con sede y cuenta de su empresa se guardó correctamente. Una sede de otra empresa y una cuenta sin membresía en la empresa del alta fueron rechazadas con `23503`. La [prueba de integración](../backend/test/integration/patient-registration.test.ts) verifica también que PostgreSQL rechaza cambiar a una sede ajena una ficha ya registrada.

## Verificación de S4-02

El alta y la consulta por identificador están disponibles con las cuentas de recepción y administración. En una base vacía de PostgreSQL 18.7 se aplicaron las siete migraciones y se repitió el recorrido con la API compilada por HTTP.

- Norte creó la ficha con `201`. Centro recibió `409` al intentar un alta coincidente y pudo abrir la ficha original con `200`. La consulta conservó su identificador y la sede de alta Norte.
- Centro confirmó el alta de otra persona y recibió `201` con un identificador nuevo. PostgreSQL guardó Centro, la cuenta registradora y la fecha de confirmación. Si las coincidencias cambiaron, la API devolvió el aviso actualizado.
- El alta con una empresa o sede enviada en el cuerpo recibió `403`, y Sur recibió `404` al consultar una ficha de Norte. Las dos altas sin confirmar que llegaron al mismo tiempo devolvieron un `201` y un `409`.

Pasaron cinco pruebas unitarias y diecinueve verificaciones de integración.

## Verificación de S4-03

`GET /api/patients` busca por nombre parcial o identificador exacto en la empresa autorizada de la sesión. Los resultados se ordenan por nombre normalizado e identificador, y cada fila contiene `id`, `fullName` y `registrationSite`.

En PostgreSQL 18.7 y con la API compilada, Centro encontró la ficha registrada en Norte al buscar por `alex`, `ÁLEX PRUEBA` y el UUID. Conservó el mismo identificador y la sede de alta Norte. Sur obtuvo una lista vacía por nombre y por UUID. Su acceso directo devolvió el mismo `404` que un identificador inexistente.

Las pruebas de integración verificaron también que Sur puede encontrar una ficha propia con el mismo nombre, que la paginación conserva el orden y que la búsqueda requiere una sesión y un rol autorizados. Pasaron cinco pruebas unitarias y diecinueve verificaciones de integración.

## Verificación de S4-04

Se probó `/pacientes` en Chrome mediante Playwright, con el frontend previsualizado desde `dist/`, la API compilada y PostgreSQL 18.7 inicializado desde una base vacía.

- Norte inició sesión, seleccionó su sede, corrigió un teléfono inválido y registró a Álex Prueba. La pantalla abrió la ficha con los datos guardados.
- En una sesión independiente y con un ancho de 390 píxeles, Centro encontró la ficha por nombre parcial sin acento y por identificador exacto. La ficha conservó el mismo UUID y la sede de alta Norte al abrirla y recargarla.
- Centro recibió el aviso de posible duplicado. Al abrir la ficha existente se conservó un solo registro. Al confirmar un alta distinta, se creó otro UUID con sede de alta Centro y se guardó la confirmación.
- Sur obtuvo búsquedas vacías y la ficha directa mostró «Paciente no encontrado». El cierre de sesión de Centro se mantuvo al recargar.
- Al cambiar la sede en otra pestaña de la misma sesión, el formulario anterior recibió `403`, actualizó la sede activa y no guardó el alta.

Pasaron las compilaciones del frontend y la API, cinco pruebas unitarias y diecinueve verificaciones de integración. Vite reenvió `/api` correctamente en desarrollo y en previsualización.
