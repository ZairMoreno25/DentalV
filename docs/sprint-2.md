# Sprint 2 Base de la API y los datos

Al final de la semana, cualquier desarrollador podrá iniciar la API y PostgreSQL en local, reconstruir una base vacía con migraciones y cargar dos empresas ficticias. Esa base servirá para implementar sesiones y permisos en el sprint 3 y el flujo de pacientes entre sedes en el sprint 4.

## Tareas y dependencias

| Día | Tarea | Depende de | Criterio de cierre |
| --- | --- | --- | --- |
| Lunes | **S2-01 · Definir la estructura del backend.** Elegir las herramientas de API, PostgreSQL y migraciones. Acordar cómo convivirá el backend con el frontend actual y separar la configuración local y de pruebas. | Especificación de la primera entrega del sprint 1 | Quedan documentadas las herramientas elegidas, dónde vive la API y qué variables necesita cada entorno. |
| Lunes | **S2-02 · Arrancar la API.** Crear el servicio, su comando de arranque y una ruta de comprobación de disponibilidad. | S2-01 | El comando documentado levanta la API y la ruta responde sin exponer configuración ni credenciales. |
| Martes | **S2-03 · Preparar PostgreSQL y las migraciones.** Configurar una base local y otra para pruebas. Proveer los comandos de conexión y migración con un ejemplo de configuración sin credenciales reales. | S2-01 | Se puede crear una base de pruebas vacía, conectar desde la API y ejecutar una migración. |
| Miércoles | **S2-04 · Modelar empresa, sede y pertenencia.** Crear migraciones para empresas, sedes, cuentas, membresías por empresa, roles y asignaciones por sede. Agregar restricciones para impedir que una asignación vincule una cuenta con una sede de otra empresa sin una membresía válida en esa empresa. | S2-03 | El esquema se crea desde cero y PostgreSQL rechaza una asignación cuya sede y membresía pertenecen a empresas distintas. |
| Jueves | **S2-05 · Cargar datos ficticios.** Preparar una empresa con Norte y Centro y otra con Sur. Crear las cuentas de recepción, administración y odontología identificadas en los criterios de aceptación y asignarlas al contexto correspondiente. | S2-04 | Ejecutar la carga dos veces conserva las mismas empresas, sedes y cuentas de prueba. La carga queda disponible para desarrollo y pruebas. |
| Viernes | **S2-06 · Verificar el arranque de extremo a extremo.** Ejecutar los pasos documentados desde una base vacía, verificar el acceso de la API a PostgreSQL y probar la restricción entre empresas, la repetición de la carga y la compilación del frontend. | S2-02 y S2-05 | Otra persona puede reproducir el arranque y la carga, y las pruebas confirman que el esquema acepta las asignaciones válidas y rechaza una asignación entre empresas. |

La ruta crítica es **S2-01 → S2-03 → S2-04 → S2-05 → S2-06**. El arranque de la API y la preparación de PostgreSQL pueden avanzar en paralelo después de decidir la estructura. La comprobación del viernes reúne ambas partes.

## Referencia funcional

- [Primera entrega de pacientes entre sedes](flujo-alta-y-busqueda-de-pacientes.md)
