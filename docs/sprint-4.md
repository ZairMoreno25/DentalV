# Cierre del sprint 4 de DentalV

La primera entrega de Pacientes permite registrar una ficha administrativa en una sede y recuperar el mismo registro desde otra sede autorizada de la empresa. La ficha conserva su identificador y la sede de alta. La detección de duplicados y el acceso a las fichas se limitan a la empresa de la sesión.

## Entregables

| Tarea | Resultado |
| --- | --- |
| S4-01 · Modelo y contrato | Migración de pacientes con restricciones de empresa, sede de alta y cuenta registradora. |
| S4-02 · Alta y duplicados | Alta validada, aviso de coincidencias, recuperación de una ficha existente y confirmación de otra persona con fecha y cuenta registradora. |
| S4-03 · Búsqueda y ficha | Búsqueda por nombre normalizado o UUID y detalle por UUID, con alcance de empresa. |
| S4-04 · Pantalla de Pacientes | Inicio de sesión, selección de sede, alta, búsqueda, ficha y revisión de coincidencias en el navegador. |
| S4-05 · Verificación de cierre | Reconstrucción de la base de pruebas y ejecución del recorrido con Norte, Centro y Sur. |

El [contrato de la API y la matriz de permisos](flujo-alta-y-busqueda-de-pacientes.md) reúnen el alcance y los criterios de aceptación. Los [pasos para repetir el recorrido](../README.md#probar-pacientes-entre-sedes) están en el README.

## Base de pruebas y compilación

Se usó una instancia temporal local de PostgreSQL 18.7 con cero tablas de aplicación al inicio. Pasó `db:check:test`, se aplicaron las siete migraciones y una segunda ejecución confirmó que no quedaban migraciones pendientes. Se cargaron las dos empresas ficticias con sus sedes y credenciales de prueba.

Compilaron el frontend y la API. Pasaron cinco pruebas unitarias y diecinueve comprobaciones de integración, incluidas la carga repetida, los permisos, las restricciones de empresa y el alta simultánea de posibles duplicados.

## S4-05 · Verificación en Chrome

Se probó la compilación previsualizada desde `dist/` con la API compilada y sesiones independientes de recepción. Vite también reenvió `/api` en desarrollo.

| Comprobación | Resultado |
| --- | --- |
| Alta en Norte | La pantalla señaló un teléfono inválido. Al corregirlo, la API respondió `201` y abrió la ficha con los datos guardados. |
| Búsqueda y apertura en Centro | La ficha apareció por nombre parcial sin acento y por UUID exacto. Al abrirla y recargarla, conservó el mismo UUID y la sede de alta Norte. |
| Posible duplicado | El alta coincidente recibió `409`. Abrir la ficha existente mantuvo un solo registro. Confirmar otra persona devolvió `201`, con un UUID nuevo, Centro como sede de alta y la confirmación guardada en PostgreSQL. |
| Aislamiento de Sur | Las búsquedas por nombre y UUID quedaron vacías. El acceso directo a la ficha de Norte devolvió el mismo `404` que un UUID inexistente. Sur registró un homónimo sin aviso de duplicado y sus resultados mostraron únicamente esa ficha local. |
| Sesión y sede vigentes | Cerrar sesión mantuvo la pantalla de ingreso al recargar. Cambiar de sede en otra pestaña hizo que el alta con el formulario anterior recibiera `403`; la pantalla actualizó la sede y la base conservó el mismo número de fichas. |

## Propuesta de arranque del sprint 5

**Objetivo propuesto.** Extender la ficha administrativa con edición e inactivación trazables, preservando el UUID, la empresa, la sede de alta y el historial del paciente.

1. **S5-01 · Acordar reglas y criterios de aceptación.** Definir los campos editables por recepción y administración, quién cambia el estado, cómo se muestra una ficha inactiva y qué datos se registran al modificarla. Resolver qué ocurre cuando una edición genera una posible coincidencia.
2. **Modelo y API.** Con las reglas acordadas, preparar una migración que conserve las fichas del sprint 4. Implementar la edición y el cambio de estado con permisos verificados en la API y registro de la cuenta, la sede de operación y la fecha del cambio.
3. **Pantalla y verificación.** Incorporar las acciones a la ficha. Crear en Norte, editar desde Centro con una cuenta autorizada y verificar que ambas sedes sigan consultando el mismo UUID con origen Norte. Repetir las comprobaciones de permisos y aislamiento de Sur para las operaciones nuevas y las existentes.
