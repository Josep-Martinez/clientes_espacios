<p align="center">
  <img src="public/logos/buqfit-logo.svg" alt="BuqFit" width="300" />
</p>

<h1 align="center">Encuentra tu próxima sesión de bienestar</h1>

<p align="center">
  BuqFit conecta a personas que quieren cuidarse o entrenar con profesionales y espacios donde hacerlo.
</p>

<p align="center"><strong>Prototipo funcional en desarrollo</strong></p>

## Qué es BuqFit

BuqFit reúne en un mismo lugar la búsqueda y reserva de actividades de bienestar y entrenamiento. La idea es que cada persona pueda descubrir profesionales, servicios y espacios, consultar opciones y organizar sus sesiones; y que profesionales y gestores puedan presentar sus servicios y gestionar su actividad.

El proyecto está creciendo paso a paso. La aplicación local ya permite explorar un catálogo de demostración y recorrer varios flujos de reserva y gestión, pero todavía no está preparada para atender a clientes reales.

## Qué puedes probar hoy

- Explorar servicios, profesionales y espacios desde la web.
- Probar perfiles y funciones distintas para clientes, profesionales y gestores.
- Consultar agendas y disponibilidad de demostración.
- Recorrer el flujo de reserva y ver el desglose de precios con pagos simulados.
- Probar la gestión local de perfiles, servicios, espacios y credenciales.

Los datos que vienen cargados son de demostración. La aplicación no procesa pagos reales ni ofrece todavía registro público de cuentas o una app móvil publicada.

## Cómo está construido

| Parte               | Tecnología                                                 |
| ------------------- | ---------------------------------------------------------- |
| Web                 | React, TypeScript y Vite                                   |
| API                 | Fastify y TypeScript                                       |
| Base de datos local | PostgreSQL 17 en Docker Compose                            |
| Comunicación        | La web llama a la API; solo la API se conecta a PostgreSQL |

La arquitectura mantiene el frontend, el backend y PostgreSQL separados. Así, una futura aplicación móvil podrá utilizar la misma API sin conectarse directamente a la base de datos.

## Empezar

La guía paso a paso está en **[docs/guia-buqfit-desarrollo-para-principiantes.md](docs/guia-buqfit-desarrollo-para-principiantes.md)**. Incluye requisitos, instalación para macOS, arranque y parada de la web, la API y PostgreSQL, copias de seguridad, migraciones y solución de problemas.

## Documentación

- [Guía de desarrollo e instalación local](docs/guia-buqfit-desarrollo-para-principiantes.md)
- [Preparación para PostgreSQL en producción](docs/implementacion/GUIA_POSTGRESQL_PRODUCCION.md)
- [Documentación funcional y técnica](docs/DOCUMENTACION_COMPLETA_BUQFIT.md)
- [Plan de la primera versión](docs/implementacion/PLAN_BUQFIT_V1.md)
- [Plan de geolocalización y desplazamientos](docs/implementacion/PLAN_GEOLOCALIZACION_Y_DESPLAZAMIENTOS.md)

La guía de producción describe trabajo pendiente: no configura servicios ni implica que BuqFit ya esté desplegado.
