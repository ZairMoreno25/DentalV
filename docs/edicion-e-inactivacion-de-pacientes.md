# S5-01 · Edición e inactivación de pacientes entre sedes

Esta especificación amplía la [primera entrega de Pacientes](flujo-alta-y-busqueda-de-pacientes.md). La ficha pertenece a una empresa. El alta queda vinculada a su sede original y cada modificación se atribuye a la sede desde la que se hizo.

## Permisos por rol

| Acción en Pacientes | Recepción | Administración | Odontología |
| --- | --- | --- | --- |
| Operar desde una sede de su empresa | Sede activa con asignación vigente | Cualquier sede activa de la empresa que administra | Sede activa con asignación vigente para sus funciones autorizadas |
| Registrar pacientes y revisar o confirmar posibles duplicados del alta | Sí, desde su sede de operación | Sí, desde su sede de operación | No |
| Buscar y abrir fichas activas e inactivas de su empresa | Sí, incluidas las registradas en otra sede | Sí, incluidas las registradas en otra sede | No con este rol en el módulo administrativo |
| Editar teléfono y correo de una ficha activa | Sí | Sí | No |
| Editar nombres, primer y segundo apellido o fecha de nacimiento de una ficha activa | Sí | Sí | No |
| Inactivar una ficha desde una sede autorizada | No | Sí | No |

La tabla asume una cuenta activa con un solo rol, una membresía vigente y una sede autorizada elegida en la sesión. Con más de un rol, se aplican los permisos de los roles vigentes del contexto seleccionado. La API comprueba la empresa, la sede, el rol y los campos solicitados. El alcance de esta especificación es la ficha administrativa y su inactivación. La reactivación, la fusión de fichas y el expediente clínico quedan para entregas posteriores.

## Reglas de edición e inactivación

- **Identidad de la ficha.** El UUID, la empresa, la sede de alta, la cuenta registradora y la fecha de alta permanecen fijos. Centro puede actualizar una ficha de Norte desde Centro si ambos pertenecen a la misma empresa y la cuenta tiene el permiso aplicable.
- **Edición parcial.** Recepción y Administración pueden modificar todos los datos administrativos capturados en la ficha activa. Los campos omitidos conservan su valor. `null` borra un dato opcional. Nombres y primer apellido requieren texto con contenido. Se mantienen las [validaciones y normalización del alta](flujo-alta-y-busqueda-de-pacientes.md#contrato-de-la-api-de-pacientes). Una solicitud que mezcla datos editables con datos del alta original se rechaza completa.
- **Coincidencias al corregir la identidad.** Un cambio en nombres, primer apellido o fecha de nacimiento vuelve a comprobar coincidencias por nombres normalizados, primer apellido normalizado y fecha igual o ausente en alguna ficha. La revisión incluye activas e inactivas de la empresa y excluye el UUID editado. Si hay coincidencias, se bloquea el guardado y se devuelven las fichas a revisar. La edición de contacto o segundo apellido se puede guardar aunque ya exista un homónimo. El alta mantiene su confirmación de persona distinta.
- **Inactivación.** El estado se aplica en todas las sedes de la empresa. La búsqueda muestra activas por defecto. Una ficha inactiva sigue disponible en modo de lectura por su URL directa o mediante el filtro de inactivos y participa en la detección de duplicados del alta.
- **Versiones.** Las fichas comienzan en la versión `1`, incluidas las migradas desde el sprint 4. Cada cambio efectivo incrementa la versión. Un guardado con versión anterior devuelve un conflicto y la pantalla debe recargar la ficha antes de guardar otra vez. Una edición con versión vigente que deja los mismos valores normalizados conserva la versión. Repetir una inactivación ya aplicada devuelve la ficha inactiva y conserva su versión, aunque el reintento use la versión anterior.
- **Trazabilidad.** Guardar el cambio efectivo y su evento juntos en una transacción. Registrar UUID de la ficha, empresa, cuenta, sede de operación, fecha del servidor, acción (`edit` o `inactivate`), nombres de los campos que cambiaron y versión resultante. La ficha guarda los valores vigentes. Las consultas, solicitudes rechazadas y escrituras sin cambios dejan intacto el historial.

## Contrato de la API para el sprint 5

Las rutas mantienen la cookie de sesión y `Cache-Control: no-store`. Las nuevas escrituras requieren el `Origin` autorizado, JSON y `X-DentalV-Expected-Site` con el UUID de la sede que muestra la pantalla. La sede y la cuenta que se registran en la auditoría se obtienen de la sesión. El encabezado se compara con la sede activa. Los parámetros y el cuerpo se validan en el servidor.

| Método y ruta | Entrada | Respuesta exitosa |
| --- | --- | --- |
| `GET /api/patients` | `q`, `limit` y `offset` mantienen las reglas del sprint 4. `status` acepta `active` o `inactive` y vale `active` por defecto. | `200` con `{ "patients": [...], "limit": 25, "offset": 0 }`. Cada resumen añade `status` a `id`, `fullName` y `registrationSite`. |
| `GET /api/patients/:patientId` | UUID válido. Recepción y Administración pueden consultar los dos estados en su empresa. | `200` con la ficha. |
| `POST /api/patients` | Mantiene el contrato del alta del sprint 4. | `201` con la ficha activa en versión `1`. Los candidatos de un aviso `409` incluyen el estado de cada ficha. |
| `PATCH /api/patients/:patientId` | Recepción y Administración pueden enviar `phone`, `email`, `givenNames`, `firstLastName`, `secondLastName` y `birthDate`. Enviar JSON con `version` y al menos uno de estos campos. Ejemplo `{"version":1,"givenNames":"Ana María","birthDate":"1990-03-12"}`. | `200` con la ficha actualizada, o con la ficha vigente si los valores normalizados coinciden. |
| `POST /api/patients/:patientId/inactivate` | Solo Administración. JSON con `version`. Ejemplo `{"version":2}`. | `200` con la ficha inactiva. La primera transición incrementa la versión y registra el evento. Los reintentos devuelven la misma ficha sin otro evento. |

La ficha conserva los campos del contrato anterior y añade `status` (`active` o `inactive`) y `version` (entero positivo). Así, el detalle, el alta y las mutaciones usan la misma representación. Los resúmenes de búsqueda y duplicados muestran `status` y mantienen los tres campos anteriores.

| Respuesta | Cuándo se devuelve |
| --- | --- |
| `400` | UUID o filtro inválido, JSON incorrecto, versión ausente o no válida, edición sin campos, campo desconocido o encabezado de sede requerido ausente o inválido. Los datos de paciente inválidos devuelven `{ "message": "Datos del paciente inválidos", "fieldErrors": { ... } }`. |
| `401` | Sesión ausente, revocada, vencida o cuenta inactiva. |
| `403` | Origen no autorizado, contexto sin acceso, encabezado de sede distinto a la sesión o rol sin acceso a la acción. Intentar enviar datos de control del origen de la ficha, como `companyId`, `siteId`, `registrationSiteId`, `registrationSite`, `id`, `createdByAccountId` o `createdAt`, también devuelve `403`. |
| `404` | Para una cuenta con permiso de ejecutar la acción en su contexto, la ficha pertenece a otra empresa o el UUID es inexistente. Ambos casos devuelven `{ "message": "Paciente no encontrado" }`. |
| `409 PATIENT_INACTIVE` | Se intenta editar una ficha propia inactiva. El cuerpo incluye `code` y `message`. |
| `409 PATIENT_VERSION_CONFLICT` | Una escritura sobre una ficha activa usa una versión desactualizada. El cuerpo incluye `code`, `message` y `currentVersion`. La pantalla vuelve a consultar el detalle. |
| `409 POSSIBLE_DUPLICATE` | La corrección de identidad coincide con otra ficha de la empresa. El cuerpo incluye `code`, `message` y `candidates`, con los mismos campos que los resúmenes de búsqueda. La solicitud queda sin aplicar. |

Para las escrituras, resolver primero el acceso general a la acción. Para una cuenta autorizada y una solicitud válida, localizar la ficha dentro de su empresa antes de evaluar estado, versión o duplicados. Así, una cuenta de Sur obtiene el mismo `404` para un UUID ajeno que para uno inexistente, independientemente de su estado.

## Criterios de aceptación

**Datos de prueba.** Usar Norte y Centro en la empresa A, Sur en la empresa B, y las cuentas de recepción de cada sede. Usar también la cuenta de Administración de A operando desde Centro y la cuenta de Odontología de Norte. Para las pruebas de API y navegador, preparar `administracion.sur@dentalv.test` con membresía activa y rol de administración únicamente en B. Registrar una ficha ficticia en Norte y guardar su UUID y su versión inicial. Usar otra ficha propia para las operaciones autorizadas de Sur.

| Caso | Resultado esperado |
| --- | --- |
| **CA-01 · Editar entre sedes.** Recepción de Centro corrige nombres, primer y segundo apellido, fecha de nacimiento, teléfono y correo de la ficha de Norte. | `200`. Norte encuentra el mismo UUID con todos los datos corregidos y sede de alta Norte. La ficha sigue en la misma empresa y PostgreSQL registra `edit`, la cuenta de Centro, la sede Centro, los campos modificados y la nueva versión. |
| **CA-02 · Permisos y validación.** Recepción envía un teléfono válido junto con un cambio de sede de alta o intenta inactivar. Después envía un teléfono inválido o una fecha futura. | Los intentos de alterar el origen o inactivar reciben `403`. Los datos inválidos devuelven `400` con el error del campo. Se rechaza cada solicitud completa y la ficha y el historial conservan sus valores. `null` en un campo opcional lo limpia si la edición es válida. |
| **CA-03 · Inactivar desde Centro.** Administración inactiva la ficha de Norte y ambas sedes recargan búsqueda y detalle. | `200`. Ambas sedes dejan de verla en la búsqueda de activos y pueden abrirla por UUID o por el filtro de inactivos. Está en solo lectura, conserva el UUID y sede Norte y registra `inactivate` con la cuenta y sede de Centro. `PATCH` posterior devuelve `409 PATIENT_INACTIVE`. Reintentar la inactivación devuelve `200` con la misma versión y un solo evento. |
| **CA-04 · Aislar Sur.** Recepción y Administración de Sur buscan por nombre y UUID. Consultan por enlace directo e intentan editar o inactivar según su rol. | Los filtros `active` e `inactive` excluyen la ficha de Norte. Las acciones que cada rol sí puede ejecutar sobre fichas propias devuelven para la ficha ajena el mismo `404` que para un UUID inexistente. Se vuelve a comprobar tras inactivarla. Editar e inactivar una ficha propia de Sur con permisos funciona. |
| **CA-05 · Odontología y acceso vigente.** Odontología consulta el módulo. Una cuenta autorizada intenta guardar tras revocarse su sesión, perder su asignación o cambiar la sede desde otra pestaña. | Odontología recibe `403` con su único rol. La sesión revocada recibe `401`. La asignación revocada o la sede desactualizada reciben `403`. La ficha y el historial conservan sus valores. |
| **CA-06 · Duplicados.** Recepción corrige la identidad para hacerla coincidir con otra ficha activa o inactiva. Probar también una ficha propia sin candidatos y un homónimo de Sur. | El conflicto `409` muestra candidatos de la misma empresa. El UUID de la ficha editada y los homónimos de otra empresa quedan fuera de la lista. Una corrección válida sin coincidencias se guarda. Un alta coincidente con una ficha inactiva muestra el aviso con su estado. |
| **CA-07 · Ediciones simultáneas.** Dos cuentas envían cambios distintos sobre la misma versión. | La primera edición válida cambia la ficha y registra un evento. La segunda recibe `409 PATIENT_VERSION_CONFLICT`. Al recargar ve la primera edición. Una edición posterior con la versión vigente y los mismos valores normalizados devuelve `200` sin incrementar la versión ni crear un evento. |
| **CA-08 · Migración y recorrido de cierre.** Aplicar el esquema desde una base vacía y desde una base con fichas del sprint 4. Repetir el recorrido en Chrome con sesiones independientes. | Los datos de alta existentes se conservan y las fichas migradas quedan activas en versión `1`. Pasan el flujo Norte–Centro, los intentos de Sur y la regresión de alta, búsqueda y duplicados. |
