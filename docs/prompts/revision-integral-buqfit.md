# Prompt para revisar BuqFit de punta a punta

Copia este texto en Codex cuando quieras hacer una revisión completa del proyecto.

```text
Quiero que revises y pruebes BuqFit de punta a punta. Explícame los resultados en español claro y distingue los fallos confirmados de las dudas.

Antes de ejecutar comandos:

1. Lee AGENTS.md, README.md, docs/guia-buqfit-desarrollo-para-principiantes.md, package.json, compose.yaml y la configuración relacionada con la aplicación.
2. Comprueba la rama actual y los cambios locales. No los borres, sobrescribas, restaures ni incluyas en un commit.
3. Averigua cuáles son los comandos reales de comprobación mirando los scripts existentes. No inventes comandos.
4. Comprueba que Docker está disponible y que PostgreSQL responde. No leas ni imprimas secretos de archivos .env.
5. Antes de cambiar datos, confirma que existe una copia de seguridad reciente. Si una comprobación puede alterar datos locales, prepara una base de datos aislada y explícame cómo la separaste.

Límites de seguridad:

- No añadas servicios externos de base de datos, cuentas, CLI, SDK ni dependencias de proveedores.
- No ejecutes `docker compose down -v`, `docker volume rm`, `git clean` ni `git reset --hard`.
- No borres ni sobrescribas datos o volúmenes que existían antes de esta revisión.
- Puedes permitir que un script existente elimine su propia base temporal, creada durante esta revisión, solo después de comprobar el nombre y confirmar que no es la base local `buqfit` ni una base preexistente. Si no puedes confirmar esto, deja la base temporal intacta y explica el motivo.
- No conectes pruebas a datos de producción, cuentas externas ni servicios de pago.
- No publiques, despliegues, hagas push, abras pull requests ni cambies credenciales.
- No muestres contraseñas, tokens, cookies, datos personales ni contenido de copias de seguridad.
- Si una comprobación necesita borrar o reemplazar datos preexistentes, detente y presenta el riesgo y una alternativa aislada.

Revisa y comprueba, usando solo los scripts y herramientas que ya existan:

1. Instalación y configuración local. Comprueba las dependencias, las variables de entorno de ejemplo y que los secretos estén ignorados por Git.
2. PostgreSQL en Docker. Comprueba su estado de salud, persistencia, puerto local, comandos de inicio y parada, migraciones, semillas y creación de copias de seguridad.
3. Migraciones y datos. Comprueba que las migraciones se aplican en orden y que el esquema y los datos esenciales se pueden leer. Evita modificar o eliminar datos del usuario.
4. Backend. Ejecuta las comprobaciones disponibles para TypeScript, lint, compilación y pruebas unitarias o de integración. Comprueba el endpoint de salud y las rutas principales de la API.
5. Web. Ejecuta las comprobaciones disponibles para lint, tipos, compilación y pruebas. Si hay herramientas de navegador instaladas, recorre los flujos principales de la interfaz y anota los errores visibles en consola.
6. Integración web y API. Confirma que la web habla con el backend y que solo el backend accede a PostgreSQL.
7. Git y dependencias. Busca referencias al proveedor eliminado, secretos versionados, comandos peligrosos en scripts y cambios no relacionados con la tarea.
8. Documentación. Compara los comandos documentados con package.json, los scripts y la configuración reales.

Ejecuta las pruebas existentes que sean seguras en el entorno disponible. No añadas una batería de pruebas nueva durante esta revisión. Si falta una prueba necesaria, descríbela y explica cómo se podría hacer en una base aislada.

Si una comprobación falla, conserva la salida útil sin revelar datos sensibles, identifica la causa y corrige solo los problemas que estén claramente dentro del alcance. Vuelve a ejecutar únicamente las comprobaciones afectadas y las comprobaciones generales existentes.

Al terminar, informa:

- Qué comandos ejecutaste y cuáles pasaron o fallaron.
- Qué flujos recorriste en web y API.
- Qué datos o volúmenes tocaste. Si no tocaste ninguno, indícalo.
- Qué errores corregiste y en qué archivos.
- Qué no pudiste comprobar y por qué.
- Los riesgos pendientes y el siguiente paso recomendado.
```
