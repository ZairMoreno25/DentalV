# Cierre del sprint 1 de DentalV

El sprint dejó una compilación reproducible y definió el primer flujo funcional. La base está preparada para implementar la API y el modelo de empresas y sedes en el sprint 2.

## Entregables

| Entregable | Resultado |
| --- | --- |
| Compilación del frontend | Se corrigió el import del avatar que detenía TypeScript y se incluyó Geist en los archivos de producción. |
| Guía de desarrollo | El [README](../README.md) documenta instalación, arranque, compilación y previsualización. Los cuatro comandos se verificaron en una copia limpia de Windows con Node.js 24. |
| Primera entrega funcional | La [especificación](flujo-alta-y-busqueda-de-pacientes.md) contiene el alcance, la matriz de permisos y 11 casos de aceptación para alta y búsqueda entre sedes. Se aplicarán al implementar el módulo. |
| Integración continua | El [workflow](../.github/workflows/build.yml) ejecuta `npm ci` y `npm run build` en Ubuntu para pull requests. La evidencia de la ejecución se consulta en **Checks** del PR de cierre. |
| Preparación del sprint 2 | El [plan del sprint 2](sprint-2.md) reúne seis tareas ordenadas con dependencias y criterios de cierre. |

## Arranque del sprint 2

La primera tarea es elegir las herramientas de la API y de migraciones de PostgreSQL, y acordar la estructura del backend y la configuración local y de pruebas. Después pueden avanzar en paralelo el arranque de la API y la preparación de PostgreSQL.

La semana termina cuando se pueda arrancar la API, reconstruir una base vacía y cargar de forma repetible dos empresas ficticias. La primera tendrá Norte y Centro, y la segunda tendrá Sur. Una prueba de base de datos debe comprobar que una asignación a una sede de otra empresa se rechaza cuando la membresía corresponde a la empresa equivocada.
