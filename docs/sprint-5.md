# Sprint 5 · Edición e inactivación de pacientes entre sedes

El sprint cerró con la edición y la inactivación de pacientes entre sedes verificadas. Centro puede actualizar una ficha creada en Norte y Administración puede inactivarla desde una sede autorizada. Norte y Centro consultan la misma ficha con el UUID, la sede de alta y el historial conservados. Sur solo puede operar sobre pacientes de su empresa.

El punto de partida es el [cierre del sprint 4](sprint-4.md), que verificó el alta, la búsqueda, los duplicados y el aislamiento entre empresas.

## Plan semanal

| Día | Tarea | Depende de | Cómo verificar |
| --- | --- | --- | --- |
| Lunes | **S5-01 · Definir permisos, estado y contrato.** Completada en la [especificación de edición e inactivación](edicion-e-inactivacion-de-pacientes.md). | S4-05 | La especificación incluye la matriz por rol, los casos de Norte, Centro y Sur y el perfil de Administración de Sur que se usará en las pruebas. |
| Martes | **S5-02 · Migrar el estado y el historial de cambios.** Completada en la [migración de pacientes](../backend/db/migrations/1797552000000_add_patient_status_and_history.sql). | S5-01 | Verificada desde una base vacía y otra con fichas del sprint 4. Las tres fichas existentes conservaron sus datos y quedaron activas en versión `1`. PostgreSQL rechazó cruces de paciente, sede y cuenta. |
| Miércoles | **S5-03 · Implementar edición e inactivación en la API.** Completada. La API aplica permisos por acción y guarda cada cambio efectivo junto con su evento de auditoría. | S5-01 y S5-02 | Recepción de Centro editó todos los campos, Administración inactivó la ficha y Sur recibió `404` en los intentos de acceso a la ficha ajena. La evidencia queda en la verificación de S5-03. |
| Jueves | **S5-04 · Conectar la ficha y la búsqueda.** Completada. La ficha permite editar, muestra el estado y ofrece la acción de inactivar a Administración. La búsqueda distingue fichas activas e inactivas. | S5-03 | En Chrome, Centro editó e inactivó y Norte consultó los cambios en el mismo UUID. Las dos sedes recuperaron la ficha mediante el filtro de inactivos. |
| Viernes | **S5-05 · Ejecutar el cierre y documentar el resultado.** Completada. El recorrido pasó con una base vacía y con una base actualizada desde el sprint 4. | S5-02, S5-03 y S5-04 | Se comprobaron en las dos bases la edición, la inactivación, la auditoría, el aislamiento de Sur y la regresión de alta, búsqueda y duplicados. |

**Ruta crítica.** S5-01 → S5-02 → S5-03 → S5-04 → S5-05. El guion de pruebas del navegador puede prepararse desde el lunes, una vez acordados los criterios de aceptación.

## Reglas de trabajo del sprint

El detalle de cada regla, los campos del contrato y las respuestas esperadas están en [S5-01](edicion-e-inactivacion-de-pacientes.md).

- **Recepción y Administración.** Pueden editar nombres, apellidos, fecha de nacimiento, teléfono y correo de pacientes activos de su empresa desde una sede autorizada. La inactivación corresponde a Administración. Odontología conserva los permisos del sprint 4 para este módulo.
- **Inactivación.** Aplica a toda la empresa. Las búsquedas ordinarias muestran fichas activas. El filtro de inactivos y la consulta directa permiten abrir una ficha inactiva en modo de lectura dentro de la misma empresa.
- **Trazabilidad.** Cada cambio conserva el UUID, la empresa, la sede, la fecha y la cuenta del alta original. El registro de cambios indica quién actuó, desde qué sede y cuándo, además de la acción y los campos modificados. La ficha y su registro de cambios se guardan juntos.
- **Duplicados y concurrencia.** Una corrección de nombre o fecha de nacimiento revisa coincidencias en la misma empresa, incluidas las fichas inactivas, y excluye la propia ficha. Si surge una coincidencia, la API avisa antes de guardar. Si dos personas editan la misma versión, el segundo guardado devuelve un conflicto y la pantalla pide revisar los datos vigentes. Repetir una inactivación deja un solo evento de cambio de estado.

## Criterios de cierre entre sedes

1. **Origen preservado.** Norte crea la ficha. Recepción de Centro corrige los datos administrativos. Norte encuentra el mismo UUID con los datos actualizados y Norte como sede de alta. El cambio queda atribuido a la cuenta de Centro y a su sede de operación.
2. **Estado compartido.** Administración inactiva la ficha desde Centro. En Norte y Centro desaparece de la búsqueda de activos y se puede abrir como inactiva con el filtro correspondiente o por URL directa. Se conserva el alta y el registro de cambios.
3. **Permisos vigentes.** Recepción puede editar los datos administrativos de la ficha activa. Si intenta alterar los datos del alta original o inactivar la ficha, recibe `403`. Una sesión revocada recibe `401`. La API rechaza una sede desactualizada y deja intacta la ficha.
4. **Aislamiento.** La búsqueda de Sur por nombre y UUID excluye la ficha de Norte. Las consultas y mutaciones por UUID ajeno devuelven `404` para una cuenta de Sur con el rol necesario en su propia empresa. Una operación equivalente sobre una ficha propia de Sur sí funciona.
5. **Regresión.** Las compilaciones y pruebas pasan desde una base vacía migrada. Las fichas de una base del sprint 4 conservan sus datos al actualizarla, y los recorridos de alta, búsqueda y duplicados siguen funcionando.

## Verificación de S5-02

La migración agrega `status` y `version` a `dentalv.patients`. `dentalv.patient_changes` registra la acción, los nombres de los campos modificados, la versión resultante, la sede de operación, la cuenta y la fecha del evento. Las claves foráneas compuestas exigen que paciente, sede y membresía correspondan a la misma empresa. La API del miércoles usará este esquema para guardar cada cambio y su evento en una transacción.

| Entorno temporal en PostgreSQL 18.7 | Resultado |
| --- | --- |
| Base vacía | Se aplicaron las ocho migraciones. Al repetir el comando no quedaron cambios pendientes. El historial estaba vacío antes de las pruebas. |
| Base con datos del sprint 4 | Se aplicó únicamente la nueva migración. Se compararon campo por campo tres fichas de Norte, Centro y Sur, incluida una confirmación de posible duplicado. Se conservaron el UUID, la empresa, los datos administrativos y los datos originales del alta. Las tres quedaron activas en versión `1`. La segunda ejecución no aplicó cambios. |
| Integridad en ambas bases | La [prueba de integración](../backend/test/integration/patient-history.test.ts) guardó una edición y una inactivación desde Centro sobre una ficha de Norte. PostgreSQL devolvió `23503` al cruzar por separado el paciente, la sede o la cuenta con otra empresa. También rechazó repetir la versión de un evento y registrar campos incompatibles con la acción. |

La API compiló. Pasaron las cinco pruebas unitarias y, en cada base, las veinte pruebas de integración.

## Verificación de S5-03

Se implementaron `PATCH /api/patients/:patientId` y `POST /api/patients/:patientId/inactivate`. El detalle y el alta devuelven el estado y la versión de la ficha. La búsqueda aplica el filtro de estado y muestra activas por defecto. La carga ficticia incluye una cuenta administradora de Sur para las pruebas de aislamiento.

| Comprobación | Resultado |
| --- | --- |
| Edición desde Centro | Recepción corrigió nombres, ambos apellidos, fecha de nacimiento, teléfono y correo. Norte consultó los cambios con el mismo UUID y sede de alta Norte. La auditoría registró la cuenta y la sede Centro. |
| Inactivación | Recepción recibió `403`. Administración de Centro inactivó la ficha y las dos sedes la recuperaron por UUID o con el filtro de inactivos. Repetir la acción conservó la versión y un solo evento de inactivación. |
| Aislamiento de Sur | Las búsquedas excluyeron la ficha ajena. Las acciones que cada cuenta de Sur podía ejecutar en su empresa devolvieron `404` para el UUID de Norte, incluida la inactivación con Administración de Sur. Una ficha propia de Sur pudo editarse e inactivarse con los roles correspondientes. |
| Integridad de la auditoría | Una edición concurrente recibió `409`. Las solicitudes inválidas o denegadas y la edición sin cambios conservaron la ficha y el historial. Un fallo al insertar la auditoría revirtió la edición. Los avisos de duplicados incluyeron solo fichas de la misma empresa, activas e inactivas. |

Compiló el backend y pasaron cinco pruebas unitarias. Las [pruebas de integración](../backend/test/integration/patient-api.test.ts) sumaron veintisiete comprobaciones en cada base, tanto desde cero como al migrar datos del sprint 4. El recorrido de Norte, Centro y Sur también pasó por HTTP con la API compilada y cookies de sesión.

## Verificación de S5-04

Se ejecutó el recorrido en Chrome con Playwright y sesiones independientes, sobre la compilación del frontend, la API compilada y PostgreSQL 18.7 iniciado desde una base vacía.

| Comprobación en el navegador | Resultado |
| --- | --- |
| Editar desde Centro y consultar desde Norte | Recepción de Centro corrigió nombres, ambos apellidos, fecha de nacimiento, teléfono y correo. Norte cargó los cambios en la misma ficha. Se conservaron el UUID y Norte como sede de alta. |
| Validación, duplicados y concurrencia | Con un ancho de 390 píxeles, Centro vio el campo de teléfono inválido y el enlace a una ficha coincidente. Norte intentó guardar un borrador con una versión anterior y recargó la ficha mediante **Cargar ficha actual**. La edición de Centro se conservó. |
| Inactivar y filtrar | Recepción disponía de edición. Administración de Centro pudo cancelar o confirmar la inactivación. Cuando confirmó, la ficha desapareció de la búsqueda de activos. Norte y Centro la abrieron como inactiva y de solo lectura al filtrar por **Inactivos**. |
| Aislamiento y auditoría | Administración de Sur obtuvo búsquedas vacías en ambos filtros y recibió `404` al intentar abrir la URL de Norte. PostgreSQL guardó exactamente una edición y una inactivación para esa ficha, ambas atribuidas a las cuentas correspondientes de Centro. |

Compilaron el frontend y la API. Pasaron cinco pruebas unitarias y veintisiete de integración. Vite reenvió `/api` en desarrollo y en previsualización.

## Cierre de S5-05

Se compiló el frontend y la API y se ejecutó el recorrido en Chrome con sesiones independientes. Se usaron dos instancias temporales de PostgreSQL 18.7 con datos ficticios.

| Entorno | Resultado |
| --- | --- |
| Base vacía | Se aplicaron ocho migraciones. Norte creó la ficha que después se editó e inactivó desde Centro. |
| Base del sprint 4 | Se partió de siete migraciones y cuatro fichas, incluida una confirmación de duplicado. La actualización aplicó solo la migración de estado e historial. Las cuatro fichas conservaron sus datos y quedaron activas en versión `1`. En Chrome se editó e inactivó una ficha de Norte que ya existía antes de migrar. |

En las dos bases, repetir las migraciones dejó el esquema al día. Pasaron cinco pruebas unitarias y, en cada base, las veintisiete de integración.

- **Edición e inactivación.** Recepción de Centro corrigió los seis campos administrativos. Norte cargó los cambios sobre el mismo UUID y con Norte como sede de alta. Después de que Administración de Centro confirmara la inactivación, ambas sedes abrieron la ficha en modo de lectura con el filtro de inactivos.
- **Auditoría e integridad.** Cada ficha comprobada conservó el UUID, la empresa, la sede, la cuenta y la fecha de alta. PostgreSQL guardó exactamente dos eventos con fecha y campos modificados, uno de edición de Recepción de Centro en versión `2` y uno de inactivación de Administración de Centro en versión `3`. El borrador anterior de Norte recibió un conflicto y la edición guardada se conservó.
- **Aislamiento de Sur.** En Chrome, Administración de Sur obtuvo búsquedas vacías por el UUID ajeno en ambos filtros y recibió `404` al abrir la ficha. La integración confirmó que las consultas y mutaciones autorizadas sobre fichas propias quedan limitadas a la empresa y devuelven `404` para una ficha ajena.
- **Regresión del sprint 4.** Se volvió a registrar, buscar y abrir una ficha entre sedes. Abrir una coincidencia conservó una sola ficha. Confirmar que se trataba de otra persona creó una segunda ficha con otro UUID y sede de alta Centro.

## Propuesta de arranque del sprint 6

**Objetivo propuesto.** Incorporar el directorio de dentistas y su asignación por sede. La agenda necesitará saber qué profesional está activo en cada sede antes de poder asignarle una cita.

1. **S6-01 · Definir el perfil profesional y los permisos.** Acordar los datos mínimos del dentista, cuándo se vincula una cuenta de acceso y qué pueden consultar o modificar Administración, Recepción y Odontología.
2. **Modelar la pertenencia a empresa y la asignación a sedes.** Reutilizar empresas, sedes y cuentas. Definir cómo se relaciona la asignación profesional con los permisos vigentes por sede, y cómo conservar sus registros al inactivar una asignación.
3. **Probar el recorrido entre sedes.** Registrar un dentista para Norte y Centro, inactivar su asignación en Centro y comprobar que siga activo en Norte con el mismo identificador. Verificar que Administración de Sur solo pueda consultar o gestionar profesionales de su propia empresa.
