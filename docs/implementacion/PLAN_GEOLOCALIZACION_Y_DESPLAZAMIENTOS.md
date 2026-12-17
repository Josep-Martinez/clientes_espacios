# BuqFit — plan de geolocalización y desplazamientos

**Estado:** plan detallado; todavía no aplicado en código  
**Entorno actual:** PostgreSQL local en Docker Compose y datos de prueba; no hay despliegue público
**Primera cobertura:** Comunitat Valenciana, con estructura preparada para el resto de España

## 1. Objetivo y reglas de producto

BuqFit debe ofrecer horarios compatibles con la ubicación real del servicio y con las preferencias de desplazamiento de cada profesional. La ubicación se utiliza para filtrar resultados y validar reservas; no se utiliza para mostrar rutas.

Reglas acordadas:

- Cada profesional configura su ubicación base privada, el radio máximo desde esa base, el tiempo máximo que acepta invertir entre dos servicios, el margen adicional entre sesiones y el modo de desplazamiento que utiliza.
- No se aplica una regla global de 15 minutos. El máximo de viaje y el margen son valores elegidos por el profesional.
- El máximo de tiempo de viaje y el margen cumplen funciones distintas. Un desplazamiento tiene que estar dentro del máximo del profesional y el hueco libre tiene que cubrir el tiempo estimado más su margen.
- El radio desde la base se comprueba por separado del tiempo de viaje. Estar dentro del radio no significa automáticamente que una cita sea alcanzable a tiempo.
- BuqFit calcula los minutos internamente. No muestra geometría de ruta, pasos, navegación ni itinerarios al cliente o al profesional.
- La ubicación pública del profesional es aproximada y puede mostrar municipios o zonas elegidas por él. No revela su domicilio ni el punto exacto de su base.
- Para servicios a domicilio, la dirección exacta del cliente se pide antes de consultar los horarios finales. Sin el punto preciso no se puede prometer que una franja cumpla el máximo de desplazamiento.
- Para servicios en gimnasio o sala se utiliza la ubicación exacta registrada para ese espacio. Para servicios online no se calcula desplazamiento.
- La dirección exacta de un cliente solo se comparte con el profesional asignado cuando existe una reserva confirmada y la necesita para prestar el servicio. Se conserva privada y no aparece en búsquedas públicas.
- Si falta una ubicación o el proveedor no puede calcular el tiempo, el sistema no ofrece esa franja como disponible. No se sustituye el cálculo de ruta por distancia en línea recta.

## 2. Estado actual del repositorio

La primera iteración tiene ubicaciones de ejemplo con valores sintéticos `x_km` y `y_km` en `buqfit.locations`. La búsqueda y las reservas las leen desde `server/availability.ts`, `server/catalog-service.ts` y `server/booking-service.ts`. El tiempo de viaje actual se estima con una fórmula basada en la distancia euclídea (`distancia × 4 + 5` minutos). Esta fórmula sirve para la demo, pero no representa calles, barreras, tráfico, entradas ni tiempos reales de conducción.

Las preferencias del profesional ya contemplan `base_location_id`, `max_radius_km`, `max_travel_minutes` y `buffer_minutes`. La interfaz está en el panel de preferencias profesionales de `src/App.tsx`. El cliente busca por `areaLocationId`; las rutas de API y sus validaciones están en `server/app.ts`. Las asignaciones de agenda guardan `location_id` en `resource_allocations`, y las reservas lo guardan en `booking_occurrences`.

La sustitución debe ser aditiva y gradual: primero introducir coordenadas reales y contratos, luego cambiar los cálculos, y retirar `x_km/y_km` cuando búsqueda, checkout, seeds y pruebas ya no dependan de ellos.

## 3. Experiencia de ubicación

### 3.1 Perfil del profesional

1. En “Ubicación base”, el profesional busca una dirección o población en un campo con autocompletado.
2. BuqFit muestra una vista de mapa centrada en el resultado, con un marcador que se puede mover para ajustarlo a la entrada o al punto correcto del edificio.
3. El profesional confirma el punto. Puede introducir la dirección manualmente aunque no conceda permiso de geolocalización al navegador.
4. En una sección separada elige las zonas públicas en las que quiere aparecer. Estas zonas no se derivan de la dirección privada ni publican el marcador base.
5. Configura radio máximo, tiempo máximo de viaje, margen entre sesiones y modo de desplazamiento. Los campos conservan la alineación visual del formulario actual y muestran debajo una explicación corta de cada valor.
6. La interfaz distingue “Radio desde la base” de “Tiempo máximo entre servicios”. El mapa permite corregir el punto; nunca dibuja rutas.

El selector debe funcionar con teclado y lector de pantalla, tener etiquetas visibles, resultados seleccionables sin ratón, controles táctiles de al menos 44 × 44 px y un diseño móvil que mantenga los campos alineados. Todas las etiquetas, errores y textos de ayuda se integran en la arquitectura i18n de BuqFit (`es`/`en`), sin cadenas nuevas aisladas. La localización del navegador es opcional; el permiso no se solicita al abrir el perfil.

### 3.2 Búsqueda y reserva del cliente

1. La exploración empieza con una zona amplia, como municipio o código postal. Se usa para encontrar profesionales cercanos; no basta para validar un desplazamiento concreto.
2. Tras elegir un servicio a domicilio, el cliente introduce la dirección exacta o selecciona el punto en el mapa. El pin se puede ajustar manualmente, especialmente en edificios nuevos o zonas rurales.
3. Solo entonces BuqFit solicita y muestra los horarios finales para esa dirección. El cliente ve disponibilidad y precio, no el cálculo ni el itinerario.
4. Al continuar al checkout, el servidor conserva la ubicación necesaria para revalidar la reserva. Si entre la consulta y el checkout cambia la agenda o el cálculo, el servidor actualiza o rechaza la franja antes de crear la retención.
5. Una vez confirmada la reserva, la dirección completa queda visible para el cliente y el profesional asignado. No se devuelve a otros profesionales ni se incluye en el perfil público.

Si el cliente todavía no quiere facilitar una dirección, puede explorar profesionales y servicios, pero no debe recibir horarios a domicilio presentados como definitivos. Las modalidades en gimnasio, sala u online siguen usando sus ubicaciones propias y no requieren una dirección residencial del cliente.

### 3.3 Mapa

El mapa es una herramienta para escoger y confirmar puntos, no una pantalla de navegación. La primera iteración debe probar una librería ligera (Leaflet o MapLibre) con teselas/servicio cartográfico del IGN o CartoCiudad y su atribución visible. No se integrará Google Maps ni se enviarán rutas al navegador. Mantener el proveedor de visualización intercambiable para poder cambiarlo si cambian sus condiciones o disponibilidad.

Los servicios de CartoCiudad son gratuitos con la atribución indicada por el propio servicio. Antes de publicar el mapa, verificar también la política vigente de uso del servicio de teselas seleccionado, límites, caché y atribución. No asumir que una URL pública de teselas garantiza disponibilidad ilimitada.

## 4. Datos y migración de base de datos

### 4.1 Modelo geográfico objetivo

La migración debe separar cuatro conceptos que ahora se mezclan bajo `locations`:

| Concepto | Uso | Visibilidad |
|---|---|---|
| Área administrativa | País, comunidad, provincia, municipio, localidad y, cuando exista, código postal o barrio | Pública para búsqueda |
| Punto base del profesional | Origen privado para radio y cálculo de desplazamiento | Profesional propietario y backend |
| Cobertura profesional | Áreas en las que el profesional quiere ofrecerse; puede seleccionar varias | Pública de forma aproximada |
| Punto del servicio | Dirección exacta de cliente o coordenadas del gimnasio/sala | Privada; se comparte según la reserva |

Crear un catálogo de áreas (`geo_areas`) con código de país, código de origen, nombre normalizado, nivel administrativo, relación padre-hijo y alias de búsqueda. Un identificador del proveedor no debe ser la clave primaria de BuqFit: se guarda como referencia externa para permitir cambiar de fuente.

Mantener las áreas seleccionables separadas de los puntos exactos. Añadir una relación de cobertura (`professional_service_areas`) que permita asignar varias áreas a un profesional sin revelar su ubicación base. Asociar el punto exacto a la ubicación privada del profesional, a cada sala/gimnasio y al destino privado de la reserva a domicilio.

### 4.2 Coordenadas

Usar PostGIS con puntos `geography(Point, 4326)` y un índice GiST para distancias y búsquedas por radio. Guardar y devolver las coordenadas con orden explícito longitud/latitud en integraciones externas, y convertirlas en el límite de entrada/salida de BuqFit para evitar errores de ejes. Habilitar PostGIS en un esquema `extensions`, nunca en `public`; comprobar que la migración funciona con la imagen oficial de PostgreSQL usada por Docker Compose. Si el entorno local no incluye la extensión, resolverlo antes de migrar mediante imagen compatible o usar temporalmente columnas `latitude`/`longitude` más cálculo geodésico en servidor.

En la migración local:

- Añadir las tablas/columnas nuevas sin borrar aún `x_km/y_km`.
- Asignar puntos reales a los espacios semilla y convertir las zonas semilla en áreas administrativas canónicas.
- No inventar puntos residenciales exactos de profesionales o clientes de prueba; usar puntos sintéticos claramente marcados para seeds.
- Crear índices espaciales y restricciones de coordenadas válidas. Dejar áreas online sin punto de ruta.
- Actualizar los tipos mantenidos en `src/types/database.types.ts` a partir de la nueva migración SQL; `server/database-types.ts` deriva sus tipos de ese archivo. Comprobarlos con `pnpm typecheck`. Este repositorio no genera tipos desde PostgreSQL. Revisar que las consultas del runtime sigan usando el esquema privado `buqfit`.
- Retirar columnas sintéticas en una migración posterior, cuando no queden referencias en código, seeds ni tests.

No hace falta descargar límites geográficos completos de todos los barrios para lanzar Valencia. Empezar con códigos y jerarquía administrativa; añadir polígonos solo si una función posterior los necesita.

### 4.3 Privacidad de direcciones

El perfil público debe devolver únicamente la zona aproximada y la cobertura elegida. No incluir latitud/longitud de la base ni dirección postal en `/api/catalog`.

Las direcciones de clientes deben asociarse a la reserva o a un borrador de disponibilidad con caducidad; no a un perfil público. Evitar coordenadas exactas en query strings, telemetría y logs. En las respuestas de disponibilidad devolver solo franjas y datos públicos de servicio. Limitar la dirección de una reserva al cliente y al profesional asignado, validar permisos en servidor y eliminar o anonimizar el dato cuando venza la política de conservación definida para reservas.

El proveedor de rutas recibirá los puntos necesarios para calcular duraciones. No se le enviarán nombres, teléfonos, IDs de usuario, direcciones textuales ni datos de agenda. Informar en la política de privacidad del uso de un proveedor externo de geocodificación/rutas, sus finalidades y las coordenadas que recibe. Para mayor privacidad futura, sustituir el cálculo alojado por un motor propio; el software puede ser gratuito, pero requiere máquina, mantenimiento y datos cartográficos.

## 5. Geocodificación y proveedor de tiempos

### 5.1 Geocodificador

Para España, usar el servicio REST de CartoCiudad para buscar direcciones, población, municipio, códigos postales y resolver coordenadas. Permite geocodificación directa e inversa y tiene cobertura nacional; requiere atribución `CC BY 4.0 www.scne.es/productos.html#CartoCiudad`. Implementar un adaptador en el servidor para poder cambiar proveedor y normalizar sus respuestas. Mantener consultas de autocompletado con longitud mínima, límite de resultados, debounce y rate limit.

El pin confirmado por la persona prevalece sobre la coordenada aproximada del portal. El geocoder no puede asegurar la puerta exacta ni el acceso a un edificio: por eso se pide confirmación explícita en el mapa.

### 5.2 Cálculo de tiempos

Para el primer prototipo con datos reales, usar la API Matrix alojada de openrouteservice/HeiGIT como proveedor intercambiable. Su plan Standard ofrece cuota gratuita limitada y requiere clave; la clave vive solo en el servidor. Usar el host vigente `api.heigit.org/openrouteservice/v2/matrix`, no incrustar la URL antigua `api.openrouteservice.org`. En el alta del proveedor, revisar cuota, uso comercial, condiciones de caché y atribución actuales; no fijar en el código una cuota que pueda cambiar.

Solicitar solo duraciones y, si ayuda al prefiltrado, distancias. No solicitar ni persistir geometría. El tiempo es una estimación de red vial, no tráfico en tiempo real ni garantía de llegada. Empezar con el modo de desplazamiento que el profesional declara (coche, a pie o bicicleta, según los perfiles disponibles). No prometer transporte público en v1.

Encapsular las integraciones con contratos del estilo `GeocodingProvider.search/reverse` y `TravelTimeProvider.matrix`. Validar coordenadas, timeout, tamaño del lote y errores del proveedor; aplicar rate limit y redacción de logs. Batching y caché de duración con TTL ayudan a no consumir una llamada por cada franja, pero no deben convertir una ubicación exacta en dato público.

Si se supera cuota, el proveedor falla o una ruta no es resoluble, no devolver ese horario como disponible. Mostrar un mensaje recuperable para que el cliente reintente o elija otra modalidad. No volver silenciosamente a la fórmula actual. Para volumen futuro, comparar cuota adicional, proveedor alternativo y alojamiento propio de OpenRouteService; este último elimina cuotas del API alojado, pero no el coste de infraestructura.

## 6. Algoritmo de disponibilidad

Para cada servicio presencial que requiere desplazamiento, determinar el punto del servicio: pin exacto del cliente para domicilio o punto real del gimnasio/sala. Para modalidad online no hay desplazamiento.

La disponibilidad de un intervalo candidato debe cumplir todas estas comprobaciones:

1. No solaparse con bloqueos, reservas o retenciones activas.
2. La distancia geodésica entre la base privada del profesional y el punto candidato no supera `max_radius_km`.
3. Si existe una reserva anterior, calcular la ruta desde su ubicación hasta el punto candidato. Si no existe, calcular la ruta desde la base privada hasta el candidato. En ambos casos, el tiempo estimado no supera `max_travel_minutes`.
4. Si existe una reserva siguiente, calcular la ruta desde el candidato hasta su ubicación. Si no existe, calcular la ruta desde el candidato hasta la base privada. En ambos casos, el tiempo estimado no supera `max_travel_minutes`.
5. El margen `buffer_minutes` se añade al viaje solo en huecos entre dos servicios del calendario: anterior → candidato y candidato → siguiente. No se suma antes de la primera sesión ni después de la última.

Para rendimiento, agrupar las ubicaciones relevantes de los huecos candidatos y pedir una matriz pequeña al proveedor. No hacer una llamada HTTP por slot. Cachear resultados de forma acotada y revalidar el slot en checkout.

Las llamadas de red se hacen fuera de transacciones que mantienen bloqueos de recursos. Flujo recomendado: calcular disponibilidad con una versión de agenda; al checkout, recalcular rutas sin bloqueo; después, iniciar la transacción, adquirir los bloqueos existentes y comparar la agenda/huella de vecinos. Si cambió, liberar la transacción y recalcular una vez; si no se puede confirmar con datos actuales, rechazar la franja y actualizar disponibilidad. No esperar al proveedor externo mientras se retienen bloqueos de PostgreSQL.

La misma función de dominio debe alimentar catálogo, disponibilidad y checkout para evitar que una franja aparezca en búsqueda y se reserve bajo reglas distintas. `server/availability.ts` se convierte en el punto central del cálculo; `server/catalog-service.ts` y `server/booking-service.ts` utilizan el mismo resultado.

## 7. API y configuración

- Añadir endpoints de búsqueda geográfica para autocompletado y geocodificación inversa a través de Fastify, con esquema de respuesta propio de BuqFit.
- Actualizar el perfil profesional para aceptar un punto base confirmado, modo de viaje y cobertura pública estructurada, además de los cuatro ajustes separados.
- Cambiar la disponibilidad de domicilio para recibir una ubicación exacta en el cuerpo de la petición o mediante un identificador temporal opaco; no ponerla en la URL.
- Añadir al checkout la referencia del punto exacto y recalcular disponibilidad en el servidor; nunca confiar en minutos, distancias o precios enviados por el cliente.
- El proveedor de rutas y sus credenciales se configuran solo en variables locales del servidor y `.env.example` usa marcadores sin secreto. No poner claves en `VITE_*`.
- Si no está configurado el proveedor externo, local puede usar un adaptador determinista de pruebas con ubicaciones sintéticas. Ese adaptador no se habilita como fuente de disponibilidad real ni debe presentarse como ruta precisa.

Los límites HTTP de la API deben contemplar autocompletado y rutas: normalización de consultas, tamaño máximo de coordenadas y fecha, límite por usuario/IP, timeout corto y respuesta clara ante `429`, timeout o fallo de proveedor. Redactar cuerpos y excepciones para no dejar direcciones exactas en los logs.

## 8. Fases para aplicarlo

### Fase 0 — Contratos y protección de datos

- [x] Documentar las reglas de producto de esta propuesta.
- [x] Auditar el cálculo sintético y las rutas de búsqueda/reserva actuales.
- [ ] Acordar modo inicial de viaje y qué datos de dirección se conservan tras una reserva.
- [ ] Verificar PostGIS en PostgreSQL local y las condiciones/atribuciones vigentes de los proveedores elegidos.

**Salida:** decisiones cerradas, contrato de ubicaciones y variables de configuración definidos.

### Fase 1 — Migración geográfica local

- [ ] Preparar migración compatible y semillas con áreas administrativas y coordenadas sintéticas claramente identificadas.
- [ ] Añadir puntos PostGIS, índice espacial, catálogo de áreas, cobertura profesional y destino privado de reserva.
- [ ] Mantener por ahora `x_km/y_km`; validar regeneración de tipos.
- [ ] Actualizar consultas de agenda, salas y catálogo para leer la estructura nueva.

**Salida:** base local reiniciable desde cero con el esquema geográfico nuevo y los datos de demo.

### Fase 2 — Búsqueda de lugares y selector de mapa

- [ ] Crear adaptador CartoCiudad en Fastify para autocomplete y reverse geocoding.
- [ ] Implementar selector de ubicación reusable con input alineado, resultados, mapa, pin arrastrable y confirmación.
- [ ] Conectar el selector al perfil profesional y a los puntos fijos de salas/gimnasios.
- [ ] Añadir búsqueda inicial por municipio/código postal y el paso de dirección exacta para domicilio antes de presentar franjas finales.
- [ ] Mostrar atribución del proveedor cartográfico y permitir escribir la dirección sin usar el mapa.

**Salida:** usuarios pueden buscar y confirmar su zona/punto con coordenadas reales; el mapa no muestra rutas.

### Fase 3 — Adaptador de viaje y políticas

- [ ] Implementar cliente Matrix server-side, con host actual, clave secreta, timeout, rate limit y redacción de datos.
- [ ] Añadir selección de modo de viaje del profesional y validación de valores.
- [ ] Crear caché limitada de duraciones y métricas de cuotas/fallos sin registrar coordenadas.
- [ ] Implementar respuesta fail-closed cuando no se puede calcular una ruta necesaria.

**Salida:** BuqFit devuelve minutos estimados entre puntos sin publicar geometrías ni rutas.

### Fase 4 — Disponibilidad exacta

- [ ] Sustituir `travelDistanceKm` y `travelMinutesForDistance` en la decisión real por geodistancia y proveedor de rutas.
- [ ] Aplicar máximo de radio, máximo de tiempo y margen, por separado, con vecino anterior y siguiente.
- [ ] Hacer que catálogo y checkout compartan la misma función y revaliden reservas concurrentes.
- [ ] Exigir destino exacto antes de presentar horarios finales para sesiones a domicilio.
- [ ] Mantener online sin ubicación y usar coordenada fija para salas/gimnasios.

**Salida:** solo se muestran y confirman franjas compatibles con ubicación, agenda y preferencias del profesional.

### Fase 5 — Privacidad, accesibilidad y retirada de la demo

- [ ] Revisar serializadores públicos y permisos para que las ubicaciones exactas no salgan en catálogo ni perfiles ajenos.
- [ ] Confirmar que la dirección de una reserva solo llega al cliente y al profesional asignado cuando corresponde.
- [ ] Revisar accesibilidad con teclado, lectores de pantalla, contraste, estados de carga y móvil.
- [ ] Retirar `x_km/y_km` tras eliminar sus últimas referencias.
- [ ] Actualizar documentación completa, README, seeds y generación de tipos.

**Salida:** experiencia usable en móvil y escritorio; perfiles públicos solo enseñan zonas aproximadas.

### Fase 6 — Prueba piloto y expansión

- [ ] Probar primero Valencia y alrededores, con casos urbanos y rurales.
- [ ] Revisar cuotas, latencia, geocodificaciones fallidas y diferencias de tiempos antes de invitar profesionales reales.
- [ ] Ampliar a toda España usando las áreas y direcciones de CartoCiudad, sin cambiar el modelo de BuqFit.
- [ ] Incorporar nuevos países mediante adaptadores de geocodificación/rutas y códigos administrativos compatibles.

**Salida:** expansión geográfica controlada, con proveedor sustituible y cuotas visibles para operar.

## 9. Criterios de aceptación

- La interfaz nunca aplica un máximo global de 15 minutos: una prueba con dos profesionales con preferencias distintas produce resultados distintos.
- Una duración de viaje que supera el máximo del profesional invalida el hueco aunque haya margen amplio, tanto en las rutas entre sesiones como en la ida desde la base a la primera y el regreso desde la última.
- Un hueco menor que viaje estimado + margen se invalida aunque el viaje esté por debajo del máximo.
- Se prueban las dos direcciones de agenda: cita anterior → candidata y candidata → siguiente.
- El radio base es un límite separado y usa coordenadas reales; un punto fuera del radio se descarta aunque la ruta sea corta.
- Domicilio usa el pin preciso confirmado; municipio/centroide por sí solos nunca garantizan una franja final.
- Sala/gimnasio usan su punto fijo y online no requiere dirección ni cálculo de ruta.
- Si la API Matrix falla, excede cuota o devuelve un trayecto no resoluble, no se anuncia una disponibilidad incorrecta.
- El checkout vuelve a validar ubicación, agenda, ruta y margen ante cambios concurrentes.
- La API pública y las vistas de otros profesionales no devuelven domicilio base, dirección del cliente ni coordenadas exactas.
- Ni respuestas, ni logs, ni URLs incluyen polilíneas, pasos de navegación o dirección textual innecesaria.
- El mapa se puede manejar sin ratón; el cliente puede corregir el pin y enviar la dirección manualmente.
- Hay pruebas de geocodificación incompleta, pin movido, rural, código postal ambiguo, zona fuera de cobertura, límites exactos del radio, horario sin vecino y fallo del proveedor.

## 10. Coste y límite de “gratis”

En el desarrollo local, el mapa, PostGIS y el código de cálculo pueden usarse sin pagar una licencia de Google. CartoCiudad publica sus servicios sin coste con atribución. HeiGIT/openrouteservice ofrece una cuota Standard gratuita que sirve para validar la integración y para un piloto de volumen bajo, pero no equivale a capacidad ilimitada ni a un SLA; sus cuotas y condiciones deben comprobarse de nuevo antes de abrir el servicio.

Cuando BuqFit tenga más solicitudes que la cuota gratuita, las opciones serán contratar capacidad, cambiar de proveedor o alojar un motor abierto. Alojarlo uno mismo evita cuotas por petición, pero exige servidor, almacenamiento, actualizaciones, copias, monitorización y operación. Un marketplace público no puede prometer coste cero permanente si aumenta el uso; sí se puede llegar a los primeros pilotos sin contratar Google Maps y medir el consumo antes de asumir un gasto.

## 11. Referencias técnicas oficiales

- [CartoCiudad — directorio y geoprocesamiento REST](https://www.cartociudad.es/web/portal/directorio-de-servicios/geoprocesamiento)
- [CartoCiudad — preguntas frecuentes, cobertura, licencia y atribución](https://www.cartociudad.es/web/portal/faq)
- [IGN — catálogo de servicios geográficos](https://www.ign.es/web/ide-area-nodo-ide-ign)
- [HeiGIT — API Matrix de openrouteservice](https://giscience.github.io/openrouteservice/api-reference/endpoints/matrix/)
- [HeiGIT — límites vigentes de API alojada](https://giscience.github.io/openrouteservice/hosted-api-restrictions)
- [HeiGIT — acceso server-side y cuotas](https://giscience.github.io/openrouteservice/frequently-asked-questions.html)
- [openrouteservice — migración de `api.openrouteservice.org` a `api.heigit.org`](https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912)
- [PostGIS — documentación oficial](https://postgis.net/documentation/)

**Última revisión de referencias:** 1 de diciembre de 2026. Volver a comprobar cuotas, dominio, atribución, licencia y condiciones antes de desplegar una prueba pública.
