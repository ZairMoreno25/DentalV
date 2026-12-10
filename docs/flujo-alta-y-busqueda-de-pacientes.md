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

## Recorrido y posibles duplicados

1. Recepción de **Norte** busca a **Alex Prueba** antes de registrar el alta. Si encuentra la ficha correcta, la abre y termina el recorrido.
2. Si hace falta el alta, recepción captura los datos. Al guardar, el servidor busca coincidencias en la empresa activa. Marca una posible coincidencia cuando los nombres y el primer apellido normalizados son iguales y la fecha de nacimiento coincide o falta en alguna ficha.
3. Si aparece un aviso, recepción puede abrir la ficha existente. Si comprueba que es otra persona, confirma expresamente el alta y el sistema registra esa confirmación junto con el usuario y la fecha. Abrir el aviso por sí solo no guarda una ficha.
4. Si se crea la ficha, el servidor genera el identificador interno y registra la sede, el usuario y la fecha de alta. La confirmación muestra el identificador a recepción.
5. Recepción de **Centro** encuentra la ficha por nombre o identificador. La ficha conserva su identificador y la sede Norte. Abrirla desde Centro no registra una atención ni cambia el origen.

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
