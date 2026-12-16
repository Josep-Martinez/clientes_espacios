# BuqFit · reservas de bienestar

BuqFit conecta a clientes con profesionales y espacios para sesiones de bienestar y entrenamiento.

## Arquitectura actual

- Web: React, Vite y TypeScript.
- API: Fastify, ejecutado en el ordenador durante el desarrollo.
- Datos: PostgreSQL 17 en Docker Compose.
- Acceso: web y futuro móvil llaman a `/api`; solo Fastify accede a PostgreSQL.
- Migraciones SQL: `db/migrations/`.
- Datos sintéticos de demostración: `db/seed.sql`.

## Requisitos

- macOS con Docker Desktop instalado.
- Node.js 22 o superior.
- pnpm 12.15.0.

El comando de desarrollo se ocupa de abrir Docker Desktop en macOS si el motor no está en marcha. Para comprobar Docker manualmente:

```bash
docker info
```

## Primer arranque

Desde la carpeta del proyecto:

```bash
pnpm install
pnpm dev
```

Abre <http://127.0.0.1:5173>. La API local responde en <http://127.0.0.1:3001>.

`pnpm dev` abre Docker Desktop en macOS si está cerrado, espera a que el motor esté listo y después inicia PostgreSQL, la API y la web. `pnpm db:start` también puede iniciar Docker Desktop por sí solo. El primer arranque crea credenciales aleatorias en `.env.docker.local`, aplica migraciones pendientes y carga los datos de demostración solo si la base está vacía. Las contraseñas quedan fuera del repositorio.

## Uso diario

```bash
pnpm dev
```

`pnpm dev` abre Docker Desktop en macOS cuando hace falta, inicia PostgreSQL y después arranca la API y la web. Para terminar la aplicación, pulsa `Ctrl+C`. PostgreSQL puede quedarse encendido. Para detenerlo conservando sus datos:

```bash
pnpm db:stop
```

La próxima vez usa `pnpm dev`. No hay que reconstruir la base ni volver a cargar las semillas.

## Comandos de base de datos

| Comando                       | Para qué sirve                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| `pnpm db:start`               | En macOS abre Docker Desktop si hace falta, inicia PostgreSQL y aplica migraciones. Carga semillas solo en una base vacía. |
| `pnpm db:status`              | Muestra si PostgreSQL está activo.                                                            |
| `pnpm db:stop`                | Detiene PostgreSQL sin borrar el volumen.                                                     |
| `pnpm db:migrate`             | Aplica migraciones SQL que aún no se han aplicado.                                            |
| `pnpm db:seed`                | Carga datos ficticios una sola vez, solo si no hay datos.                                     |
| `pnpm db:backup`              | Guarda una copia privada en `backups/`.                                                       |
| `pnpm local:calendar:refresh` | Mueve fechas de demostración que ya quedaron en el pasado.                                    |
| `pnpm test:integration`       | Usa una base desechable local para las pruebas de integración existentes.                     |

No se ofrece un comando de reinicio que borre datos. No uses `docker compose down -v`, `docker volume rm` ni borres `buqfit_postgres_data`: el volumen contiene la base persistente de desarrollo. Las copias de `backups/` también pueden contener datos privados; no las subas a GitHub.

## PostgreSQL y persistencia

Compose está en `compose.yaml`. El servicio `postgres` publica el puerto `55432` solo en `127.0.0.1`, y su comprobación de salud espera a PostgreSQL antes de seguir. Los datos viven en el volumen Docker `buqfit_postgres_data`, fuera del contenedor. Al detener o recrear el contenedor, el volumen permanece.

La conexión administrativa (`DATABASE_ADMIN_URL`) se usa solo para migraciones, semillas y copias. Fastify usa la cuenta restringida `buqfit_runtime` mediante `DATABASE_URL`. Estas variables están en `.env.docker.local`, ignorado por Git y nunca deben tener prefijo `VITE_`.

`.env.example` contiene nombres y valores de ejemplo; no contiene credenciales válidas. El proyecto genera `.env.docker.local` con contraseñas aleatorias al iniciar la base por primera vez. Conserva este archivo local: si lo pierdes, no podrás autenticarte con la base existente.

## Migraciones SQL

Cuando cambie el esquema:

1. Añade un archivo SQL nuevo en `db/migrations/`, con prefijo de fecha y hora y un nombre descriptivo.
2. No edites una migración que ya se aplicó; crea otra que haga el cambio.
3. Revisa cuidadosamente cualquier migración que elimine o transforme columnas o filas.
4. Aplica el cambio localmente con `pnpm db:migrate`.
5. Actualiza los tipos TypeScript del proyecto en el mismo cambio.

El sistema registra nombre y huella SHA-256 de cada migración en PostgreSQL. Si alguien modifica una migración ya aplicada, el comando se detiene para evitar que las bases diverjan.

## Copias e importación

Crea una copia local con:

```bash
pnpm db:backup
```

El archivo se guarda con permisos privados en `backups/`, carpeta ignorada por Git. Para recuperar datos, primero prepara una base de destino vacía y verifica que la copia corresponde a ese esquema. No ejecutes una restauración sobre una base que contenga datos necesarios.

El volumen anterior y la copia lógica se conservan como respaldo. La importación al volumen `buqfit_postgres_data` se completó y sus recuentos principales se verificaron. Consulta la [guía paso a paso para principiantes](docs/guia-buqfit-desarrollo-para-principiantes.md) para los detalles y los pasos locales.

## Comprobaciones disponibles

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
pnpm quality:check
```

`pnpm test:integration` requiere Docker funcionando. No se ejecutan pruebas automáticamente al iniciar la aplicación.

## Ramas Git

- `main`: versión estable.
- `staging`: integración antes de considerar un cambio estable.
- `feature/nombre`: rama de trabajo creada desde `staging`; se propone hacia `staging` mediante pull request.
- Al completar un conjunto de cambios, se propone `staging` hacia `main` mediante otro pull request.

Una rama `staging` no es una web de pruebas desplegada. Si más adelante se necesita, debe tener entorno y base de datos independientes de producción.

## Más información

- [Guía de desarrollo de BuqFit para principiantes](docs/guia-buqfit-desarrollo-para-principiantes.md)
- [Preparación del despliegue PostgreSQL en producción](docs/implementacion/GUIA_POSTGRESQL_PRODUCCION.md)
- [Documentación funcional y técnica](docs/DOCUMENTACION_COMPLETA_BUQFIT.md)
- [Plan de la primera versión](docs/implementacion/PLAN_BUQFIT_V1.md)
