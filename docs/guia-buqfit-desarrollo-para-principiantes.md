# Guía de desarrollo de BuqFit para principiantes

> Estado revisado el 17 de diciembre de 2026. Esta guía explica cómo instalar las herramientas, arrancar BuqFit en local y cuidar sus datos. Incluye también los pasos opcionales para importar una copia histórica.

## 1. Qué encontré

BuqFit ya tiene web y API propias. La configuración de desarrollo usa PostgreSQL 17 en Docker Compose y mantiene las credenciales separadas del código.

| Parte | Situación actual |
| --- | --- |
| Web | React 19, TypeScript y Vite, en `src/`. |
| API | Fastify 5 y TypeScript, en `server/`. |
| Acceso a datos | La API usa `pg`; la web nunca se conecta directamente a PostgreSQL. |
| Base local | PostgreSQL 17 en Docker Compose (`compose.yaml`), accesible solo desde `127.0.0.1:55432`. |
| Migraciones | SQL versionado en `db/migrations/`; semillas ficticias en `db/seed.sql`. |
| Scripts | `pnpm db:start`, `db:stop`, `db:migrate`, `db:seed`, `db:backup`, `db:status`; `pnpm dev` prepara la base y arranca API y web. |
| Móvil | Todavía no hay proyecto nativo, Capacitor o Expo. |
| CI | `.github/workflows/quality.yml` valida el destino y el nombre de la rama, comprueba que incluya `staging`, exige descripción y comprobaciones en la PR, inicia PostgreSQL en Docker y ejecuta el control de calidad. |

La base activa usa el volumen Docker `buqfit_postgres_data`. La importación se comprobó con 12 actores, 32 pedidos, 32 reservas y 0 documentos privados. El respaldo incluye las 37 tablas de BuqFit. El catálogo de requisitos se gestiona mediante una migración y se conserva como dato canónico del esquema nuevo. Se conservan el volumen antiguo y la copia lógica `backups/buqfit-legacy-postgres.dump`. También se creó una copia de la base nativa en `backups/buqfit-2026-12-16T15-42-25.282Z.dump`. Las copias están protegidas y excluidas de Git. Las tablas de cuentas internas, archivos y secretos del sistema antiguo no tenían datos de usuario.

Durante la importación se conserva también la base parcial `buqfit_partial_import_backup`, creada al corregir un primer intento interrumpido. La aplicación no la usa. No la borres mientras quieras mantener esa copia adicional.

El archivo `.env.local` anterior no se usa con PostgreSQL nativo. Sus datos no se imprimen ni se mezclan con las credenciales nuevas, que se generan en `.env.docker.local`.

## 2. Qué significa cada pieza

- **Git** guarda el historial de cambios en el ordenador.
- **GitHub** guarda una copia remota del repositorio y permite revisar cambios. Git funciona aunque no se publique nada.
- Una **rama** es una línea de trabajo separada. Permite cambiar código sin alterar inmediatamente la versión estable.
- Un **commit** es una captura con nombre de los cambios preparados. Es como un punto de guardado del proyecto.
- Un **pull request (PR)** es una propuesta para revisar y combinar una rama con otra. Crear un PR no combina automáticamente los cambios.

La rama predeterminada de GitHub es `main`, que contiene la versión estable y de producción. GitHub la muestra al visitar el repositorio y la propone inicialmente como base de las PR nuevas. Para una tarea de desarrollo, cambia la base de `main` a `staging` antes de abrir la PR. La rama de trabajo sigue creándose desde la versión actual de `staging`.

El flujo acordado es:

```text
main  ← PR automática desde staging  ← PR desde feature/mi-cambio
```

- `main`: versión estable.
- `staging`: cambios integrados y revisados antes de considerarlos estables.
- `feature/nombre`: una rama temporal por tarea, creada desde `staging`.

Cuando se integra una PR de trabajo en `staging`, GitHub crea o actualiza una PR en borrador desde `staging` hacia `main`. Su descripción recopila las descripciones de las PR de trabajo y añade una lista de los commits incluidos desde la última promoción. Así queda preparada la propuesta para revisar la próxima versión estable. No se fusiona ni se despliega sola. Cuando esté lista, márcala como lista para revisión. La protección de `main` exige que pasen los checks de calidad y que otra persona la apruebe. Integra esta promoción con **Squash and merge**.

Cuando la automatización llegue a la rama predeterminada `main`, al abrir o reabrir una PR GitHub solicitará revisión a `albitadubon`, `arturogonzalezdolz`, `kotoro506` y `Josep-Martinez`, dejando fuera automáticamente a quien la creó. Esto envía solicitudes de revisión, pero no exige aprobación para combinar PR hacia `staging`. La PR de promoción automática también solicita revisores al crearse.

La creación usa el token integrado de GitHub Actions y no necesita una clave secreta nueva. Por seguridad, GitHub puede dejar los workflows que responden al evento de creación de esa PR pendientes de aprobación manual. El workflow de calidad también se ejecuta en el push a `staging` sobre el mismo commit. Quitar esa aprobación previa requiere configurar un GitHub App o un token como secreto del repositorio, algo que no se ha configurado.

La automatización no modifica una PR manual ya abierta desde `staging` a `main`. Para distinguir promociones hechas con **Squash and merge**, usa como punto de partida el SHA de `staging` de la última PR promocionada, no la historia del commit de squash. Si no puede asociar un commit con una PR de trabajo, añade el resumen de ese commit. Cuando el workflow también esté integrado en `main`, puedes volver a ejecutarlo manualmente desde la pestaña **Actions** y seleccionar `staging` si necesitas regenerar la propuesta. Cada push a `staging` también lo ejecuta automáticamente.

Una rama `staging` en GitHub no crea una web de pruebas ni una base de datos separada. Si más adelante se despliega una web de staging, tendrá que usar una configuración y una base distintas de producción, con datos ficticios.

## 3. Cómo se comunican las partes

```text
Web React (navegador) ── HTTP /api ──> API Fastify ── SQL ──> PostgreSQL
App iOS/Android       ── HTTP /api ──> API Fastify ── SQL ──> PostgreSQL
```

La web y las futuras aplicaciones móviles deben llamar a la API. Solo la API conoce `DATABASE_URL` y se conecta a PostgreSQL. Las contraseñas y otras claves privadas nunca se ponen en variables `VITE_*`: Vite las incorpora al JavaScript que recibe el navegador.

Hoy Vite reenvía `/api` a Fastify en el puerto `3001`. En el futuro, las apps instaladas necesitarán una dirección HTTPS pública para encontrar la API; `127.0.0.1` solo funciona dentro del mismo ordenador o dispositivo.

## 4. Web y móvil: recomendación inicial

**Recomendación provisional: conservar React/Vite y evaluar Capacitor primero.** La documentación oficial dice que Capacitor se puede añadir a una aplicación web existente que tenga `package.json`, una carpeta de archivos compilados y un `index.html`; este repositorio ya genera `dist/` y tiene `index.html`. Eso permite compartir gran parte de la interfaz y del código web sin rehacerlo.

Capacitor crea proyectos nativos para iOS y Android y da acceso a funciones del dispositivo mediante complementos. No hace idénticas las tres versiones: navegación, teclado, cámara, permisos, notificaciones, accesibilidad, enlaces, firma y publicación necesitan pruebas y ajustes por plataforma.

Expo/React Native es una alternativa razonable si la prioridad pasa a ser una interfaz principalmente nativa. Pero React Native dibuja componentes nativos en lugar de reutilizar directamente la interfaz DOM de React web. BuqFit podría compartir parte de la lógica TypeScript y el cliente de API, pero habría que rehacer buena parte de las vistas y adaptar estilos e interacciones. No recomiendo asumir ese coste mientras React/Vite sea la interfaz existente.

No se ha instalado Capacitor ni Expo todavía. Antes de empezar hacen falta decisiones de producto sobre navegación móvil, inicio de sesión, notificaciones y funciones del dispositivo. Para compilar iOS localmente se necesita un Mac con las herramientas de Apple; Android usa las herramientas de Android. Expo ofrece compilaciones en la nube opcionales con cuotas gratuitas mensuales y planes de pago, pero no hacen falta para desarrollar la web o empezar localmente.

## 5. Arrancar y parar BuqFit

### Requisitos para macOS

1. Instala Node.js 22.13 o una versión posterior desde la [página oficial de descargas](https://nodejs.org/en/download/). Abre Terminal y comprueba la instalación:

   ```bash
   node --version
   npm --version
   ```

2. Instala la versión de pnpm que usa este repositorio:

   ```bash
   npm install --global pnpm@12.15.0
   pnpm --version
   ```

   El último comando debe mostrar `12.15.0`. La [guía oficial de instalación de pnpm](https://pnpm.io/installation) explica otras opciones si npm no puede instalarlo.

3. Instala [Docker Desktop para Mac](https://docs.docker.com/desktop/setup/install/mac-install/), arráncalo desde Aplicaciones y espera a que indique que Docker está funcionando. En Terminal, compruébalo con:

   ```bash
   docker --version
   docker info
   ```

   Docker Desktop para Mac necesita una versión compatible de macOS y al menos 4 GB de memoria. Las condiciones de licencia dependen del uso; consulta la página oficial antes de usarlo en una empresa.

4. Abre Terminal y entra en la carpeta del proyecto. Sustituye la ruta de ejemplo por la carpeta donde lo guardaste:

   ```bash
   cd ~/Projects/clientes_espacios
   ```

Si Docker está cerrado o todavía iniciándose, `pnpm dev` mostrará un aviso y no arrancará la web sin su base de datos.

En la primera instalación, instala dependencias y arranca BuqFit:

```bash
pnpm install
pnpm dev
```

`pnpm dev` inicia PostgreSQL local, aplica las migraciones pendientes y carga los datos ficticios solo si la base está vacía. Después actualiza las fechas de demostración y arranca la API y la web. Así, con Docker Desktop ya abierto, necesitas un solo comando para levantar la base y BuqFit. Abre <http://127.0.0.1:5173>; la API está en <http://127.0.0.1:3001>.

Si una API BuqFit ya responde en el puerto `3001`, el lanzador se detiene y te pide cerrarla primero. Así no reutiliza un proceso que quizá siga conectado a una base anterior. Pulsa `Ctrl+C` en la terminal de esa API y luego vuelve a ejecutar `pnpm dev`.

También se detiene si ya hay una web BuqFit en el puerto `5173`. Vite guarda la dirección del proxy de la API al arrancar; cierra la terminal de esa web con `Ctrl+C` y vuelve a ejecutar `pnpm dev` para iniciar juntas la API y la web.

Para el uso diario basta con:

```bash
pnpm dev
```

Pulsa `Ctrl+C` para parar la aplicación. PostgreSQL puede quedar encendido. Para detenerlo conservando sus datos:

```bash
pnpm db:stop
```

No borres el volumen para detener la base. Al volver, abre Docker Desktop y ejecuta `pnpm dev`. Si solo ejecutas `pnpm dev:web`, arrancas únicamente Vite y no PostgreSQL ni la API. Para usar BuqFit normalmente, ejecuta `pnpm dev`.

### Comandos disponibles

| Comando | Efecto |
| --- | --- |
| `pnpm db:start` | Inicia PostgreSQL, espera que esté saludable, aplica migraciones y siembra solo una base vacía. Requiere Docker Desktop en marcha. |
| `pnpm db:status` | Muestra estado del servicio. |
| `pnpm db:stop` | Detiene el contenedor y conserva el volumen. |
| `pnpm db:migrate` | Inicia PostgreSQL en Docker y aplica migraciones aún no registradas. |
| `pnpm db:seed` | Inicia PostgreSQL, aplica migraciones y carga datos ficticios una vez si la base está vacía. |
| `pnpm db:backup` | Guarda una copia privada en `backups/`. |
| `pnpm local:calendar:refresh` | Actualiza fechas de reservas ficticias que quedaron en el pasado. |
| `pnpm test:integration` | Ejecuta las pruebas existentes en una base de datos y con un rol temporal; elimina ambos al terminar. No altera el rol de la API. |

No existe `db:reset` porque puede borrar datos. Tampoco uses `docker compose down -v`, `docker volume rm` ni borres la carpeta `backups/` sin comprobar qué contiene.

### Docker y dónde viven los datos

`compose.yaml` configura PostgreSQL 17, una comprobación de salud con `pg_isready` y el volumen `buqfit_postgres_data`. Solo publica el puerto en loopback (`127.0.0.1`), no en Internet. El contenedor se puede parar o actualizar; el volumen conserva las tablas y filas.

Consulta el estado sin abrir ni mostrar datos: `docker ps -a` lista contenedores y `docker volume ls` lista volúmenes. El volumen Docker anterior se mantiene intacto como respaldo, junto con la copia lógica privada. La nueva base usa otro volumen.

### Abrir la base para consultar sus tablas

Primero comprueba que Docker está activo y arranca PostgreSQL si hace falta:

```bash
pnpm db:status
pnpm db:start
```

Para entrar desde la terminal con el cliente de PostgreSQL que ya viene dentro del contenedor:

```bash
docker compose --env-file .env.docker.local -f compose.yaml exec postgres psql -U buqfit_runtime -d buqfit
```

Dentro de `psql`, puedes listar las tablas y salir así:

```sql
\dt buqfit.*
\q
```

Si prefieres una aplicación visual compatible con PostgreSQL, puedes usar DBeaver Community. Crea una conexión PostgreSQL con host `127.0.0.1`, puerto `55432`, base `buqfit` y usuario `buqfit_runtime`. Lee la contraseña en tu archivo local ignorado `.env.docker.local` y no la copies en capturas, chats ni repositorios. Usa el puerto local indicado aquí y evita conectarte con el usuario administrador para consultas cotidianas. La aplicación visual es opcional, no forma parte del proyecto.

## 6. Variables privadas

Al arrancar por primera vez, el script genera `.env.docker.local` con contraseñas aleatorias para administración y para la API. El archivo está ignorado por Git y protegido con permisos del propietario. No lo compartas, no lo subas a GitHub y no pongas sus valores en variables `VITE_*`: esas variables se publican en el JavaScript que recibe el navegador.

`.env.example` documenta los nombres de las variables con marcadores sin valor real. El programa de servidor lee `.env.docker.local`; no tienes que copiar ni editar manualmente las contraseñas. Si pierdes el archivo, no crees uno nuevo encima: la contraseña nueva no coincidiría con la base existente.

`DATABASE_ADMIN_URL` es para migraciones, semillas y copias. Fastify usa la cuenta `buqfit_runtime`, con permisos limitados, mediante `DATABASE_URL`. Ni web ni móvil reciben ninguna de estas URLs.

## 7. Migraciones y conservación de datos

Una migración es un archivo SQL pequeño que cambia tablas. Las migraciones nuevas van en `db/migrations/` y se aplican con `pnpm db:migrate`. El sistema registra el nombre y la huella SHA-256 de cada archivo en `public.buqfit_schema_migrations`. Si una migración aplicada cambia, el comando se detiene: añade otro archivo en lugar de editarla. Actualiza los tipos mantenidos en `src/types/database.types.ts` cuando cambie el esquema; `server/database-types.ts` deriva de ese archivo. Ejecuta `pnpm typecheck`. Los tipos se mantienen en el proyecto; no se generan automáticamente desde PostgreSQL.

### Importar datos de una instalación antigua

BuqFit ya no incluye el CLI, los servicios ni las dependencias de Supabase. Esta exportación solo es necesaria si aún conservas una instalación local antigua y quieres llevar sus datos a una copia nueva del proyecto. El archivo debe ser un respaldo PostgreSQL personalizado, de solo datos y del esquema `buqfit`, que es el formato que acepta el importador.

En macOS, instala el cliente PostgreSQL 17 si todavía no tienes `pg_dump`. La fórmula oficial de Homebrew es `libpq@17` y no enlaza sus comandos automáticamente, así que añade su carpeta al `PATH` de esta terminal y confirma la versión:

```bash
brew install libpq@17
export PATH="$(brew --prefix libpq@17)/bin:$PATH"
pg_dump --version
```

Consulta la [fórmula oficial `libpq@17`](https://formulae.brew.sh/formula/libpq%4017) si Homebrew muestra un error. En el checkout antiguo, arranca su PostgreSQL local y confirma que usa el puerto `55432` indicado en `supabase/config.toml`. Asegúrate de que otra base local no esté usando ese puerto. Detén la web antigua, la API, los workers y cualquier tarea programada que escriba en esa base. Mantén PostgreSQL encendido para crear el respaldo y no vuelvas a permitir escrituras en el origen hasta verificar la importación y decidir el cambio al destino nuevo. Desde la carpeta antigua, ejecuta:

```bash
mkdir -p backups
chmod 700 backups
pg_dump --host=127.0.0.1 --port=55432 --username=postgres --dbname=postgres --format=custom --data-only --schema=buqfit --file=backups/buqfit-legacy-postgres.dump --password
```

`pg_dump` pedirá la contraseña en la terminal. Usa el cliente PostgreSQL 17 y no escribas la contraseña directamente en el comando. Copia el archivo `backups/buqfit-legacy-postgres.dump` a la carpeta `backups/` del checkout actual. El respaldo puede contener datos personales, así que no lo compartas ni lo añadas a Git.

Cuando `pg_dump` termine correctamente, confirma que el archivo existe y no está vacío con `test -s backups/buqfit-legacy-postgres.dump`. Mantén detenidos los procesos que escribían en la instalación antigua, ya que las escrituras posteriores no aparecerían en el volcado. Antes de importar, detén el stack antiguo desde su checkout, donde existe la CLI de Supabase:

```bash
pnpm exec supabase stop
```

Este comando detiene el stack y conserva sus volúmenes. No añadas `--no-backup`, que borra los volúmenes, ni `--all`, que detendría también otros proyectos locales. Puedes volver a iniciar la instalación antigua más adelante si necesitas consultarla. El destino de `compose.yaml` usa por defecto el mismo puerto local `55432`, así que dejar ambos PostgreSQL encendidos causa un conflicto.

Si necesitas mantener el PostgreSQL antiguo encendido, configura el destino en otro puerto libre antes de importar. En el checkout actual, edita `.env.docker.local`: cambia `POSTGRES_PORT=55432` por `POSTGRES_PORT=55433` y cambia el puerto a `55433` tanto en `DATABASE_ADMIN_URL` como en `DATABASE_URL`, sin modificar sus credenciales. Compose publica ese puerto local hacia el puerto `5432` del contenedor, y el importador comprueba que las dos URL coincidan con `POSTGRES_PORT`. Esta alternativa requiere que `.env.docker.local` ya exista; si aún no se ha creado, detén primero el origen y usa el puerto predeterminado para evitar inicializar el destino de otra manera.

En el checkout actual, cierra cualquier API o cliente PostgreSQL conectado al destino y ejecuta la importación antes de `pnpm db:start` o `pnpm dev`, porque el arranque normal puede cargar datos ficticios en una base vacía:

```bash
pnpm db:import-legacy backups/buqfit-legacy-postgres.dump
```

El importador primero copia el archivo a una carpeta temporal privada y hace todas las comprobaciones y la restauración desde esa misma copia; así, reemplazar el archivo original durante la operación no cambia los datos que se importan. Comprueba que la lista de tablas y sus bloques de datos coinciden con el esquema actual y que el destino está vacío. Conserva el catálogo `professional_qualification_rules` que mantiene la migración nueva, en vez de reemplazarlo por el catálogo archivado. También toma el bloqueo que comparten migraciones, semillas y refresco del calendario, impide temporalmente nuevas conexiones del rol de la API, exige que no haya otras conexiones abiertas y restaura en una transacción con las claves foráneas activas. Compara los recuentos por tabla y valida las relaciones antes de confirmar la importación. Si detecta una diferencia o una sesión abierta, cancela y te indica qué cerrar o revisar. No borra ni reutiliza el volumen antiguo.

El importador guarda un recibo local con la huella del archivo, la instancia PostgreSQL y los recuentos esperados. Si se interrumpe, vuelve a ejecutar `pnpm db:import-legacy` con exactamente el mismo archivo. Si los datos ya se restauraron y pasan las comprobaciones, confirma el recibo sin duplicarlos. Si la restauración falla y se confirma que todas las tablas importadas quedaron vacías, elimina el recibo pendiente y rehabilita el rol de la API para permitir corregir la causa y volver a intentarlo. Si no puede confirmar que las tablas están vacías, conserva el recibo y mantiene el rol deshabilitado para proteger los datos. Mientras el recibo siga pendiente, `pnpm db:start`, `pnpm db:migrate`, `pnpm db:seed`, el arranque directo de la API y el refresco del calendario se detienen para que no se mezclen datos ficticios con la recuperación.

La copia histórica `backups/buqfit-legacy-postgres.dump` ya se importó en la base local activa. Conserva ese archivo hasta verificar la aplicación y crear una nueva copia con `pnpm db:backup`.

No se importan componentes internos sin datos de usuario. El inventario encontró cero usuarios en el esquema de cuentas, cero secretos en el almacén local y no encontró tablas de objetos almacenados; los datos de BuqFit viven en `buqfit`. La copia completa sigue guardada por si hay que revisar otros componentes.

Una copia cotidiana se crea con `pnpm db:backup`. Los archivos en `backups/` pueden contener datos personales y nunca deben añadirse a GitHub. Para una restauración manual, consulta antes; no se debe restaurar encima de una base con datos que se quieran conservar.

## 8. Ejemplo completo del flujo Git

Antes de empezar, comprueba dónde estás y si tienes cambios sin guardar:

```bash
git status --short --branch
```

Para empezar una tarea nueva desde la rama de integración:

```bash
git switch staging
git pull --ff-only origin staging
git switch -c feature/mi-cambio
```

Haz un cambio pequeño. Después:

```bash
git status --short
git add ruta/al/archivo
git commit -m "docs: explica el arranque local"
git push -u origin feature/mi-cambio
```

En GitHub abre un pull request y selecciona:

- **base:** `staging` (donde quieres incorporar el cambio).
- **compare/head:** `feature/mi-cambio` (la rama que trae el cambio).

Espera a que se revise la PR y a que pasen las comprobaciones; luego se combina en `staging`. Ese push crea o actualiza automáticamente una PR en borrador con **base** `main` y **compare/head** `staging`. La descripción copia las secciones de descripción de las PR de trabajo y enumera los commits incluidos. Revisa esa propuesta y márcala lista cuando esté preparada. Solo se puede combinar con los checks requeridos en verde y la aprobación de otra persona. Al integrar la promoción, elige **Squash and merge**.

No cambies de rama si `git status` muestra cambios que no entiendes. Guarda el trabajo en un commit o pide ayuda; no uses `git reset --hard` ni borres archivos para “limpiar” el estado.

## 9. Si algo falla

- Docker no responde: abre Docker Desktop y ejecuta `docker info`.
- PostgreSQL no está activo: `pnpm db:status`; si hace falta, `pnpm db:start`.
- La API no conecta: comprueba que `.env.docker.local` existe, que no se ha compartido ni editado y que Docker muestra PostgreSQL saludable. No copies credenciales al chat.
- Faltan tablas: ejecuta `pnpm db:migrate`; no hagas reset.
- El puerto `55432` está ocupado: detén solo el servicio que lo usa o configura otro puerto con cuidado. No borres volúmenes.
- Una migración falla: para y conserva el mensaje de error sin credenciales. No edites migraciones aplicadas ni intentes arreglarlas borrando datos.
- Git muestra archivos desconocidos: ejecuta `git status --short --branch`; no uses `git clean` para borrarlos.

Evita `docker compose down -v`, `docker volume rm`, `git reset --hard` y `git clean -fd`. Estos comandos pueden borrar datos o trabajo local. `pnpm db:stop` es el comando normal para apagar PostgreSQL y conserva el volumen.

## 10. Costes: qué puede ser gratis y cuándo revisar

| Elemento | Para empezar | Cuándo podría costar |
| --- | --- | --- |
| React, Vite, TypeScript, Fastify, PostgreSQL, pnpm y migraciones SQL del proyecto | Software local sin cuota de servicio, usando PostgreSQL de Docker Compose. | No hay coste por usarlo localmente; sí hardware, electricidad e internet propios. |
| Docker Desktop | La página oficial ofrece uso gratuito para uso personal y ciertos equipos pequeños, educación y proyectos no comerciales. | Organizaciones fuera de los criterios gratuitos deben revisar la licencia comercial vigente. |
| Git/GitHub | Git es gratuito; GitHub Free permite repositorios y colaboración. | Para GitHub Free, la documentación actual indica US$12 de uso de cómputo incluido al mes y 500 MB para artefactos de Actions; no equivale a un número fijo de minutos porque depende del runner. Los runners estándar son gratis en repositorios públicos. El uso privado que supere la cuota puede cobrarse si se configura facturación; sin método de pago válido, GitHub bloquea el uso excedente. No he confirmado si el alta gratuita requiere tarjeta. |
| Capacitor | El runtime y los proyectos nativos se desarrollan localmente; no requiere contratar un servicio cloud. | Publicar requiere las cuentas de las tiendas; complementos o servicios de terceros pueden tener sus propios precios. |
| Expo (alternativa móvil) | SDK/CLI abiertos y Expo Services Free tienen cuotas mensuales; la página actual muestra hasta 15 compilaciones Android y 15 iOS, y 60 minutos de CI/CD. En el plan Free, al agotar la cuota no se cobra automáticamente: hay que esperar al reinicio mensual o pasar a un plan de pago. | El plan Starter figura a $19/mes más uso adicional. No se necesita Expo para la web actual. No he confirmado si el alta Free exige tarjeta; queda pendiente y no se recomienda crear cuenta por ahora. |
| Publicar en App Store | Cuenta gratuita de Apple permite probar apps en dispositivos propios con Xcode. | Publicar y usar TestFlight requiere Apple Developer Program: US$99 al año, sujeto a impuestos/región y posibles exenciones. |
| Publicar en Google Play | El desarrollo y las pruebas locales no tienen cuota de tienda. | La cuenta Play Console requiere US$25 una sola vez; también hay verificaciones de identidad/dispositivo según el tipo de cuenta. |
| Neon Free para una base de demo | 0 USD al mes, no caduca y no exige tarjeta. Incluye 100 horas de cómputo, 1 GB de base y 5 GB de transferencia por proyecto. | Al agotar cómputo o transferencia se pausa el proyecto. El límite de almacenamiento bloquea escrituras que aumenten los datos. No hay copias programadas en Free. Los planes pagados cobran por uso. |
| Railway Free para una API de demo | 0 USD al mes, no exige tarjeta y concede 5 USD de uso por ciclo. Los servicios pueden dormir y hay límites de memoria y CPU. | Cuando se agota el uso, los servicios se detienen hasta el próximo ciclo. Hobby cuesta 5 USD al mes e incluye 5 USD de uso. El exceso se cobra aparte. |
| Archivos, correo, mapas, dominio y observabilidad | No se contratan durante el desarrollo local. | Sus precios dependen del proveedor y del uso. Un dominio suele renovarse con pago. Revisar coste, tarjeta requerida y límites antes de activar cada servicio. |

No actives servicios, pagos, cuentas ni despliegues como parte de esta fase. Para evitar facturas accidentales en GitHub, consulta uso y presupuesto antes de habilitar runners grandes, artefactos voluminosos o servicios con exceso de uso. Para Expo, el plan gratuito detiene builds al alcanzar la cuota y no genera cargos por exceso.

## 11. Qué falta para continuar

1. Abrir la web y revisar manualmente los flujos principales de demostración.
2. Las comprobaciones automatizadas están ejecutadas: `pnpm quality:check` pasó con 70 pruebas unitarias, 17 pruebas de integración, formato, lint, migraciones, TypeScript, compilación y seguridad. GitHub Actions también pasó los checks de migraciones, tipos, pruebas, descripción y flujo de ramas. Para volver a ejecutarlas localmente, Docker Desktop debe estar abierto. El control de calidad aplica migraciones pendientes en tu base local; las pruebas de integración usan aparte una base temporal que eliminan al terminar.
3. Después de revisar manualmente API y web, crear otra copia con `pnpm db:backup`. Ya se creó una copia de la base nativa al finalizar esta migración.
4. Decidir el sistema de cuentas real. Los perfiles actuales son de demostración y no equivalen a registro e inicio de sesión de clientes.
5. Evaluar Capacitor cuando se definan los requisitos móviles.
6. Antes de desplegar Fastify, adaptar la configuración del servidor para aceptar el puerto `PORT` de la plataforma y escuchar en `0.0.0.0` en producción. Hoy la API está limitada intencionalmente a loopback. También habrá que configurar los orígenes web públicos y los secretos de producción.
7. La guía de despliegue de producción está en [GUIA_POSTGRESQL_PRODUCCION.md](implementacion/GUIA_POSTGRESQL_PRODUCCION.md). Es una guía de preparación con pasos previstos y bloqueos actuales. No hay un despliegue listo para ejecutar todavía.
8. Elegir alojamiento, archivos, copias, correo y dominio cuando haga falta un entorno público. Comparar precios y límites oficiales antes de habilitar facturación.

El siguiente paso de producto es definir el registro de cuentas real y cómo se incorporarán pagos antes de planificar un despliegue público. La aplicación móvil nativa y la configuración de producción aún no están implementadas.

## 12. Dónde alojaría BuqFit cuando necesitemos compartirlo

### La decisión de ahora

El desarrollo sigue siendo local y gratuito. PostgreSQL corre en Docker y Fastify en el ordenador. No se crean cuentas ni despliegues públicos durante esta tarea.

La opción futura que mejor encaja con lo que ya decidimos es **Neon para PostgreSQL y Railway para alojar nuestra API Fastify**. Neon sería el proveedor de base de datos. Railway ejecutaría el backend que ya es nuestro. La web y las aplicaciones móviles hablarían con Fastify, y solo Fastify tendría la conexión a Neon.

```text
Ahora
Web → API Fastify local → PostgreSQL en Docker

Más adelante, para una demo compartida
Web y móvil → API Fastify en Railway → PostgreSQL en Neon
```

La aplicación usa el cliente estándar `pg`, que podrá conectarse a Neon con una variable privada del servidor. Antes de desplegar habrá que adaptar Fastify para escuchar en el puerto asignado por la plataforma y en `0.0.0.0`. Ahora la API solo admite loopback por seguridad y desarrollo local. La API pública de BuqFit puede conservar su contrato.

### Neon para PostgreSQL

La documentación oficial consultada el 16 de diciembre de 2026 describe Free como un plan continuo de 0 USD al mes, sin fecha de caducidad y sin tarjeta para empezar. Incluye 100 horas de cómputo por proyecto cada mes, hasta 1 GB de PostgreSQL por proyecto y 20 GB sumando la cuenta, además de 5 GB de transferencia pública por proyecto. El cómputo se pausa después de cinco minutos sin actividad. [Precios de Neon](https://neon.com/pricing) y [límites de sus planes](https://neon.com/docs/introduction/plans)

Al llegar a las horas de cómputo o al límite de transferencia, Neon pausa ese proyecto hasta el siguiente ciclo o hasta que se cambie de plan. Al llegar al límite de almacenamiento, deja de aceptar escrituras que aumenten el tamaño. Los límites no borran los datos. En Free hay una copia manual y hasta seis horas de historial de recuperación, con máximo de 1 GB de cambios. Las copias automáticas programadas no están disponibles en Free. Por eso usaríamos Free solo para una demo con datos ficticios y conservaríamos copias externas.

Los planes de pago facturan por uso. Launch publica 0,106 USD por CU-hora, 0,35 USD por GB-mes y 500 GB de transferencia incluidos por proyecto. Después, la transferencia cuesta 0,09 USD por GB. Los avisos de gasto están disponibles en planes de pago, pero son notificaciones y no un límite automático de factura. [Tarifas y alertas de gasto](https://neon.com/docs/introduction/plans)

Neon ofrece una región en Frankfurt, dentro de la UE. La región del proyecto no se puede cambiar después de crearlo, así que hay que elegirla con cuidado. Neon declara adherencia al GDPR y ofrece un acuerdo de tratamiento. Esto no sustituye revisar las transferencias, los subencargados y las obligaciones aplicables antes de guardar datos reales. [FAQ de Neon sobre región y GDPR](https://neon.com/faqs)

### Railway para el backend

El plan Free de Railway cuesta 0 USD mensuales, no requiere tarjeta y da 5 USD de uso cada ciclo. Permite hasta tres servicios, con un máximo de 1 vCPU y 0,5 GB de RAM por servicio. Los servicios pueden dormir después de 5 a 10 minutos sin actividad saliente. Al gastarse el crédito, se detienen hasta el próximo ciclo o hasta actualizar el plan. Esto evita cargos por exceso mientras la cuenta siga en Free, pero puede dejar la demo temporalmente fuera de servicio. [Plan Free de Railway](https://docs.railway.com/pricing/free-plan) y [preguntas de facturación](https://docs.railway.com/pricing/faqs)

El plan Free es continuo. La prueba inicial de Railway ofrece un crédito de 5 USD durante 30 días y es temporal. No basaremos la arquitectura en esa prueba. Si luego se necesita que el backend esté siempre encendido, Hobby cuesta 5 USD al mes e incluye 5 USD de uso. El consumo que exceda ese importe se cobra aparte y la suscripción de pago requiere una tarjeta. [Precios de Railway](https://docs.railway.com/pricing)

En Railway Free no se puede escoger la región y Railway la asigna automáticamente. Los planes que permiten elegir región incluyen Ámsterdam. Neon ofrece Frankfurt, así que no están en la misma ciudad. Antes de desplegar hay que comprobar las opciones del plan y medir la latencia entre API y base. Los volúmenes de Railway siguen la región del servicio al que se conectan. [Plan Free de Railway](https://docs.railway.com/pricing/free-plan) y [regiones de Railway](https://docs.railway.com/deployments/regions)

### Cuándo podrían aparecer costes

El coste no depende solo del número de filas. También cuentan el cómputo, el almacenamiento, el tráfico de red, las copias, el tiempo que los servicios permanecen encendidos y el nivel de disponibilidad.

Una demo pequeña con datos inventados puede caber en los planes gratuitos actuales. Neon Free tiene límites de uso que suspenden el cómputo o bloquean escrituras al alcanzarse. Railway Free puede dormir y se detiene si consume su cuota. Es un inicio sin factura automática, pero no ofrece disponibilidad adecuada para reservas reales.

Cuando haya clientes reales, el siguiente paso sería estimar uso y decidir presupuesto para disponibilidad y copias verificadas. Neon Launch cobra según consumo y ofrece avisos de gasto. Railway Hobby mantiene servicios encendidos con un mínimo mensual de 5 USD y puede cobrar el exceso. Las copias programadas, la restauración y la alta disponibilidad deben activarse y presupuestarse por separado según el plan. Railway explica que sus bases PostgreSQL son de un solo nodo hasta que se habilita alta disponibilidad y que las copias programadas se deben configurar en planes que no las activen por defecto. [Bases de datos y alta disponibilidad en Railway](https://docs.railway.com/databases) y [copias de volúmenes](https://docs.railway.com/volumes/backups)

El comando `pnpm db:backup` de este repositorio hace una copia de la base Docker local. No sirve todavía para crear una copia de Neon. Si elegimos Neon en el futuro, antes hay que preparar y probar una forma separada de exportar y restaurar esos datos.

### Separación de desarrollo, staging y producción

Una rama Git `staging` no crea una base o una web de pruebas. Si desplegamos staging, tendrá su propia API y su propia base Neon vacía con datos ficticios. Producción tendrá otra conexión y credenciales diferentes. Nunca se conectará staging a los datos reales.

Instagram y Airbnb muestran que PostgreSQL puede crecer mediante particiones, réplicas y sistemas operados por equipos especializados. Sus artículos describen infraestructuras de gran escala, no una plantilla que BuqFit tenga que copiar desde el primer día. Mantendremos una aplicación Fastify modular y una base PostgreSQL. Revisaremos particiones, réplicas u otros componentes cuando las mediciones lo justifiquen. [Instagram sobre PostgreSQL](https://medium.com/instagram-engineering/handling-growth-with-postgres-5-tips-from-instagram-d5d7e7ffdfcb) y [Airbnb sobre disponibilidad de bases](https://airbnb.tech/infrastructure/achieving-high-availability-with-distributed-database-on-kubernetes-at-airbnb/)

No se ha creado ninguna cuenta de Neon o Railway, añadido método de pago, ni desplegado BuqFit.

## Fuentes oficiales consultadas

- [Capacitor: añadirlo a una app web existente](https://capacitorjs.com/docs/getting-started)
- [Expo: precios y límites actuales](https://expo.dev/pricing)
- [Expo: cuotas gratuitas y cargos por exceso](https://docs.expo.dev/billing/faq/)
- [Apple Developer Program: membresía y pruebas gratuitas](https://developer.apple.com/programs/)
- [Google Play Console: alta, tarifa de registro e identificación](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en)
- [Docker Compose: esperar a que PostgreSQL esté saludable](https://docs.docker.com/compose/how-tos/startup-order/)
- [Docker Compose: volúmenes persistentes](https://docs.docker.com/reference/compose-file/volumes/)
- [Instagram Engineering: PostgreSQL y fragmentación de datos (2012)](https://medium.com/instagram-engineering/sharding-ids-at-instagram-1cf5a71e5a5c)
- [Instagram Engineering: PostgreSQL al crecer](https://medium.com/instagram-engineering/handling-growth-with-postgres-5-tips-from-instagram-d5d7e7ffdfcb)
- [Airbnb: alta disponibilidad con bases distribuidas en Kubernetes (2025)](https://airbnb.tech/infrastructure/achieving-high-availability-with-distributed-database-on-kubernetes-at-airbnb/)
- [Neon: precios actuales](https://neon.com/pricing)
- [Neon: planes, cuotas y facturación](https://neon.com/docs/introduction/plans)
- [Neon: regiones y FAQ sobre Frankfurt y GDPR](https://neon.com/faqs)
- [Railway: plan Free y créditos](https://docs.railway.com/pricing/free-plan)
- [Railway: precios y uso que supera créditos](https://docs.railway.com/pricing)
- [Railway: preguntas sobre facturación y tarjeta](https://docs.railway.com/pricing/faqs)
- [Railway: PostgreSQL, acceso privado y alta disponibilidad](https://docs.railway.com/databases/postgresql)
- [Railway: copias de volúmenes y programación](https://docs.railway.com/volumes/backups)
- [Railway: regiones de despliegue](https://docs.railway.com/deployments/regions)
- [GitHub: uso incluido por plan](https://docs.github.com/en/billing/reference/product-usage-included)
- [GitHub Actions: cuotas y facturación](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- [Docker Desktop: planes y licencias](https://www.docker.com/pricing/)
