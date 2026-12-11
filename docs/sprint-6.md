# Sprint 6 · Directorio de dentistas y asignación por sede

Al cierre de la semana, Administración podrá registrar un dentista, encontrar su ficha y asignarlo a Norte y Centro con un solo identificador. Al inactivar su asignación en Centro, el dentista seguirá activo en Norte. Sur operará sobre el directorio de su propia empresa.

El [sprint 5](sprint-5.md#cierre-de-s5-05) deja verificados los permisos por empresa y sede y el recorrido de Pacientes. El sprint 6 reutiliza empresas, sedes, cuentas y sesiones. La pantalla **Doctores** es el punto de entrada del directorio.

## Plan semanal

| Día | Tarea | Depende de | Cómo verificar |
| --- | --- | --- | --- |
| Lunes | **S6-01 · Definir el perfil, los permisos y el contrato.** Completada en la [especificación del directorio](directorio-de-dentistas.md). | S5-05 | La especificación incluye la matriz por rol, el vínculo con cuentas, la regla de acceso efectivo por sede y los casos de Norte, Centro y Sur. |
| Martes | **S6-02 · Crear las migraciones del perfil y sus asignaciones.** Completada. El esquema guarda perfiles por empresa con vínculo opcional a una cuenta y una asignación por dentista y sede. | S6-01 | Pasó en una base vacía y en otra reconstruida con datos del sprint 5. Los datos existentes se conservaron y PostgreSQL rechazó cruces de empresa y vínculos duplicados. |
| Miércoles | **S6-03 · Implementar la API del directorio.** Completada. La API permite registrar, buscar y editar perfiles, vincular cuentas y gestionar asignaciones por sede. | S6-01 y S6-02 | Se verificaron los permisos por rol, el acceso efectivo de Odontología por sede, la inactivación independiente de Centro y el aislamiento de Sur. |
| Jueves | **S6-04 · Conectar la pantalla Doctores.** Incorporar la búsqueda, el filtro por sede, la ficha y los controles de alta, edición y asignación que correspondan al rol. Distinguir el estado del profesional del estado de cada sede. | S6-03 | En Chrome, registrar un dentista como Administración, encontrarlo por nombre y por sede, y abrir el mismo perfil desde Norte y Centro. Inactivar su asignación en Centro y comprobar que desaparezca del filtro de asignaciones activas de Centro, siga en Norte y conserve Centro como asignación inactiva en la ficha. |
| Viernes | **S6-05 · Verificar el cierre y documentar el resultado.** Repetir el recorrido del directorio desde una base vacía y comprobarlo también tras migrar una base del sprint 5. Compilar el frontend y la API y ejecutar las pruebas de acceso y Pacientes. | S6-02, S6-03 y S6-04 | Confirmar en Chrome y PostgreSQL que exista un solo perfil, que cada sede tenga su propio estado y que Sur quede aislado en búsqueda, acceso directo y cambios. Documentar la evidencia y el punto de partida para la agenda. |

**Ruta crítica.** S6-01 → S6-02 → S6-03 → S6-04 → S6-05. El guion con las cuentas de Norte, Centro y Sur puede prepararse desde el lunes después de acordar los permisos.

## Reglas de trabajo del sprint

El alcance de campos, las respuestas de la API y los criterios detallados están en [S6-01](directorio-de-dentistas.md).

- **Perfil profesional.** Nombres y primer apellido obligatorios. Segundo apellido, especialidad, cédula y contacto opcionales. El perfil puede existir antes de vincular una cuenta de Odontología de la misma empresa.
- **Asignaciones.** Cada pareja de dentista y sede tiene su propio estado. Una cuenta vinculada necesita tanto el acceso vigente a la sede como un perfil y una asignación profesional activos para operar allí como Odontología.
- **Permisos.** Administración gestiona perfiles y asignaciones de su empresa. Recepción consulta la información operativa del directorio. Odontología consulta su propio perfil vinculado.

## Criterios de cierre

1. **Un perfil para dos sedes.** Registrar un dentista en la empresa Norte y Centro, asignarlo a ambas sedes y confirmar que cada filtro devuelve el mismo UUID.
2. **Asignaciones independientes.** Inactivar la asignación de Centro. El dentista sigue activo en Norte y su ficha conserva las dos relaciones y sus estados. Repetir la operación conserva el mismo registro de asignación.
3. **Cuenta y permisos.** Un perfil se puede consultar con el permiso aplicable antes de vincular una cuenta. Solo Administración puede cambiar las asignaciones. Con una cuenta vinculada, verificar en la API que Odontología pueda operar únicamente en sedes con acceso de cuenta y asignación profesional vigentes.
4. **Aislamiento de Sur.** Una cuenta administradora de Sur puede gestionar un perfil propio. La búsqueda excluye el perfil de Norte y Centro y su acceso directo devuelve el mismo `404` que un identificador inexistente. Las mutaciones tampoco alteran el perfil o las asignaciones ajenas.
5. **Regresión.** Las migraciones y las pruebas pasan en una base nueva y en una base del sprint 5 actualizada. Se conserva el acceso autorizado por sede y sigue funcionando el recorrido de Pacientes entre Norte y Centro, incluido el aislamiento de Sur.

## Verificación de S6-02

Las migraciones crean el [perfil profesional](../backend/db/migrations/1797638400000_create_dentists.sql) y la [asignación por sede](../backend/db/migrations/1797638400001_create_dentist_site_assignments.sql). El vínculo con la cuenta es opcional y único por empresa cuando está presente. Las claves foráneas compuestas mantienen al perfil, la sede y la membresía en la misma empresa. El estado de la asignación se guarda por sede.

| Entorno temporal en PostgreSQL 18.7 | Resultado |
| --- | --- |
| Base vacía | Se aplicaron las diez migraciones. Una segunda ejecución confirmó que no había cambios pendientes. |
| Base reconstruida con datos del sprint 5 | Solo se aplicaron las dos migraciones nuevas. Coincidieron el conteo y la huella de los datos de las once tablas previas, incluidas fichas, auditoría de pacientes, cuentas, credenciales, membresías, asignaciones y sesiones. Una sesión de Odontología mantuvo su contexto de Norte mediante la API compilada. Repetir la migración dejó el esquema al día. |
| Integridad en ambas bases | La [prueba de integración](../backend/test/integration/dentists-schema.test.ts) creó un perfil sin cuenta, lo asignó a Norte y Centro y luego vinculó una cuenta de la misma empresa. Inactivar Centro dejó Norte activo. PostgreSQL rechazó con `23503` los cruces de perfil, sede o membresía, y con `23505` una asignación repetida o el segundo vínculo a la misma cuenta dentro de la empresa. |

La API compiló. Pasaron cinco pruebas unitarias y, en cada base, veintiocho de integración. S6-03 aplicará las comprobaciones de rol y estado vigente de la cuenta a partir del esquema verificado.

## Verificación de S6-03

Se implementaron las siete rutas de `/api/dentists`. Se ejecutaron las [pruebas de integración](../backend/test/integration/dentist-api.test.ts) en PostgreSQL 18.7 desde una base vacía y otra reconstruida con datos del sprint 5. El recorrido de Norte, Centro y Sur se repitió por HTTP con la API compilada y cookies de sesión.

| Comprobación | Resultado |
| --- | --- |
| Permisos y datos | Administración registró y editó perfiles, vinculó cuentas y gestionó asignaciones. Recepción obtuvo la vista operativa y recibió `403` al intentar modificar una asignación. Odontología abrió su perfil vinculado mediante `/me`. |
| Vínculos y reintentos | Un perfil pudo existir y asignarse a sedes antes de vincular la cuenta. Repetir un vínculo devolvió el mismo perfil. Dos intentos concurrentes de vincular la misma cuenta a perfiles distintos produjeron un `200` y un `409`. |
| Norte y Centro | El mismo UUID tuvo una asignación por sede. Inactivar Centro retiró el permiso efectivo de Odontología allí, incluso para una sesión que ya tenía Centro seleccionado. Norte siguió autorizado y una cuenta con ambos roles conservó Recepción en Centro. Reactivar una asignación reutilizó la relación existente. |
| Sur | La búsqueda de Sur excluyó el perfil de Norte y Centro. Su Administración recibió el mismo `404` al acceder a un perfil ajeno que a uno inexistente y pudo gestionar un perfil de su propia empresa. |

La API compiló. Pasaron cinco pruebas unitarias y, en cada base, las treinta y cinco comprobaciones de integración, incluidas las regresiones de Pacientes y sesiones.
