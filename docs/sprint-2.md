# Sprint 2 Base de la API y los datos

Al final de la semana, cualquier desarrollador podrá iniciar la API y PostgreSQL en local, reconstruir una base vacía con migraciones y cargar dos empresas ficticias. Esa base servirá para implementar sesiones y permisos en el sprint 3 y el flujo de pacientes entre sedes en el sprint 4.

## Tareas y dependencias

| Día | Tarea | Depende de | Criterio de cierre |
| --- | --- | --- | --- |
| Lunes | **S2-01 · Definir la estructura del backend.** Completada en la [decisión de arquitectura y configuración](arquitectura-backend.md). | Especificación de la primera entrega del sprint 1 | Quedan documentadas las herramientas elegidas, dónde vive la API y qué variables necesita cada entorno. |
| Lunes | **S2-02 · Arrancar la API.** Completada. Fastify sirve `GET /api/health`. El arranque en desarrollo, la compilación, el arranque desde JavaScript y la prueba con `Fastify.inject()` quedaron verificados. | S2-01 | El comando documentado levanta la API y la ruta responde sin exponer configuración ni credenciales. |
| Martes | **S2-03 · Preparar PostgreSQL y las migraciones.** Completada. Se validaron ambos proyectos de Compose y se comprobó la conexión y la migración desde bases vacías con PostgreSQL 18.7 en Windows. | S2-01 | Ambos entornos conservan un solo registro de la migración al repetirla. El comando de pruebas rechaza la URL de desarrollo. |
| Miércoles | **S2-04 · Modelar empresa, sede y pertenencia.** Completada. Se crearon empresas, sedes, cuentas, roles, membresías, roles por membresía y asignaciones por sede. | S2-03 | Las migraciones pasan desde una base vacía. PostgreSQL acepta asignaciones dentro de la misma empresa y rechaza una sede ajena o una asignación sin membresía en la empresa indicada. |
| Jueves | **S2-05 · Cargar datos ficticios.** Completada. La carga crea Norte y Centro en una empresa y Sur en otra, con cinco cuentas de recepción, administración y odontología. | S2-04 | Dos ejecuciones desde bases vacías de desarrollo y pruebas conservan los registros y sus identificadores. La prueba de integración verifica sedes y roles. |
| Viernes | **S2-06 · Verificar el arranque de extremo a extremo.** Completada. Se reconstruyeron las dos bases desde cero y se verificaron la API, las migraciones, la carga repetida y la compilación del frontend. | S2-02 y S2-05 | La instalación desde los archivos de bloqueo y las siete pruebas del backend pasan en una copia limpia. |

La ruta crítica es **S2-01 → S2-03 → S2-04 → S2-05 → S2-06**. El arranque de la API y la preparación de PostgreSQL pueden avanzar en paralelo después de decidir la estructura. La comprobación del viernes reúne ambas partes.

## Verificación de cierre

El ensayo se ejecutó en una copia temporal de Windows sin dependencias, compilaciones ni archivos `.env`, con Node.js `24.22.3`, npm `11.4.2` y PostgreSQL `18.7`.

| Comprobación | Resultado |
| --- | --- |
| Instalación y compilación | `npm ci` pasó en frontend y backend con los archivos de bloqueo intactos. Ambos paquetes generaron su salida en `dist/`. |
| Arranque de la API | `GET /api/health` devolvió `200` con `{"status":"ok"}` tanto en desarrollo como con el JavaScript compilado. |
| Conexión y migraciones | Los comandos de conexión comprobaron las dos bases. Cada base vacía recibió tres migraciones y al repetirlas no hubo cambios pendientes. El comando de migración de pruebas rechazó la URL de desarrollo antes de conectarse. |
| Datos ficticios | En cada base, las dos ejecuciones conservaron las mismas filas e identificadores. El resultado fue de 2 empresas, 3 sedes, 5 cuentas, 5 membresías, 5 roles otorgados y 4 asignaciones a sedes. |
| Pruebas | Pasaron 4 pruebas unitarias y 3 de integración, incluidos los casos de carga repetida y restricciones entre empresas. |

Los comandos están en el [README](../README.md#postgresql-para-desarrollo-y-pruebas). La CLI de Compose validó los proyectos, puertos y volúmenes separados. Las bases del ensayo se ejecutaron en instancias nativas temporales. Queda pendiente arrancar ambos contenedores en un equipo con Docker Engine.

## Arranque del sprint 3

**Objetivo.** Que una cuenta activa pueda iniciar y cerrar sesión, operar desde una sede autorizada y recibir una denegación cuando trate de acceder a otra empresa, a una sede sin permiso o a una acción fuera de su rol.

1. **Credenciales y sesiones.** Decidir cómo se guardará el hash de la contraseña y cómo se emitirán, expirarán y revocarán las sesiones. Incorporar las migraciones necesarias y provisionar credenciales de prueba para las cuentas ficticias.
2. **Inicio y cierre de sesión.** Implementar los endpoints y probar credenciales válidas e inválidas, cuentas inactivas y revocación al cerrar sesión.
3. **Contexto y permisos en la API.** Resolver la empresa y la sede desde la sesión y comprobar el estado de la cuenta, la membresía, la asignación y los roles aplicables. Recepción opera desde sus sedes asignadas y administración puede operar en las sedes activas de su empresa, según la matriz de la primera entrega.
4. **Verificación de acceso.** Usar las cuentas ficticias Norte, Centro y Sur. Probar una solicitud autorizada, un intento de operar desde una sede ajena, un cruce entre empresas, una acción fuera del rol y una sesión que ya no concede acceso tras la revocación. Usar estos controles como base para el módulo de pacientes del sprint 4.

## Referencia funcional

- [Primera entrega de pacientes entre sedes](flujo-alta-y-busqueda-de-pacientes.md)
