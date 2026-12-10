# DentalV

Aplicación web para gestionar pacientes, historiales clínicos, dentistas y sedes de una cadena de clínicas dentales.

## Requisitos

- Node.js 24 con npm. Los pasos de esta guía se verificaron con Node.js `24.22.3` y npm `11.4.2`.

Ejecuta los comandos desde la raíz del repositorio, donde se encuentran `package.json` y `package-lock.json`. El prototipo actual usa datos de muestra y funciona sin configurar un backend ni variables de entorno.

## Instalar dependencias

```sh
npm ci
```

Este comando instala las versiones fijadas en `package-lock.json`.

## Arrancar en desarrollo

```sh
npm run dev
```

Abre la URL que muestra Vite en la terminal, normalmente `http://localhost:5173`. La página inicial redirige a `/historiales`. Para detener el servidor, pulsa `Ctrl+C`.

## Compilar y previsualizar

```sh
npm run build
```

El comando comprueba los tipos con TypeScript y genera los archivos de producción en `dist/`. Para probar esa compilación en local, ejecuta:

```sh
npm run preview
```

Abre la URL de previsualización que muestra Vite, normalmente `http://localhost:4173`.

## Documentación funcional

- [Primera entrega de pacientes entre sedes](docs/flujo-alta-y-busqueda-de-pacientes.md)
- [Cierre del sprint 1](docs/sprint-1.md)
- [Tareas y dependencias del sprint 2](docs/sprint-2.md)
