# Sesión 4 · Observabilidad y demo final — Guía de la práctica

**thePower · Proyecto 4: API de gestión de ficheros**

Hasta hoy, si un usuario recibía un error a las tres de la mañana, te enterabas cuando te escribía. Hoy le das ojos a la API. Al terminar, **puedes diagnosticar un error de producción con datos**: logs en JSON con un ID por petición, excepciones en Sentry con su contexto y métricas de uso en `/metrics`. Después provocas un error, lo diagnosticas con el agente y lo corriges pasando por todo el pipeline.

La práctica tiene **6 pasos** más la demo final y un cierre (unos 60 minutos). En cada paso tienes el prompt para el agente, los comandos y lo que deberías tener al terminar. Lo que no te dé tiempo en clase, termínalo con esta guía: lo necesitas para el vídeo de la entrega.

> **Regla de oro para toda la hora:** no aceptes nada del agente sin leerlo.

> **Si te quedas atrás:** la rama `feature/sesion4` del repositorio de referencia tiene la solución. Copia de ahí lo que necesites para seguir:
> https://github.com/lorenzoflores/proyecto4/tree/feature/sesion4

---

## Antes de empezar

Partes de cómo terminaste la sesión 3:

- `feature/sesion3` integrada en `develop` por pull request, con los checks obligatorios.
- La versión `1.0.0` en producción, desplegada con el tag `v1.0.0`.
- Los entornos `staging` y `production` en Railway (proyecto `api-ficheros`, servicio `api`) y en GitHub.

Y además necesitas:

- **Una cuenta de Sentry** ([sentry.io](https://sentry.io)). El plan gratuito (Developer) es suficiente.
- La CLI de GitHub `gh` y la CLI de Railway con sesión iniciada (`gh auth login`, `railway login`).
- El remoto `ref` apuntando al repositorio de referencia, por si necesitas copiar algo:

```bash
git remote add ref https://github.com/lorenzoflores/proyecto4.git   # si no lo tienes
```

> Si no tienes la sesión 3 terminada, parte de la rama [`feature/sesion3`](https://github.com/lorenzoflores/proyecto4/tree/feature/sesion3) de referencia.

---

## Resumen de la teoría

Lo justo para entender por qué los prompts piden lo que piden.

**1. Las tres señales.** Observabilidad es poder responder preguntas sobre el sistema sin cambiar el código para averiguarlo.

| Señal | Pregunta que responde |
|---|---|
| **Logs** | ¿Qué pasó exactamente en esta petición? |
| **Métricas** | ¿Cuánto, cuántas veces y con qué tendencia? |
| **Trazas** | ¿Por qué servicios pasó y dónde se tardó? |

Con una sola API bastan logs, errores y métricas. Las trazas importan cuando hay varios servicios: no las implementamos en este proyecto.

**2. Logs estructurados.** Un log en texto libre solo se puede leer; uno en JSON se puede filtrar. El campo clave es el **reqId**: cada petición recibe uno, todas sus líneas de log lo llevan y se devuelve al cliente en la cabecera `X-Request-Id`. Es el hilo del que tiras para reconstruir lo que pasó.

- **Siempre:** nivel, ID de petición, ruta, estado y duración.
- **Nunca:** contraseñas, tokens ni el contenido de los ficheros. Un log es otro sitio por donde se filtra un secreto.

Usamos **pino** (escribe JSON y es muy rápido) con **pino-http**, que asigna el reqId y registra cada petición al terminar. Su opción `redact` tacha campos sensibles antes de escribirlos.

Así es una línea real de nuestra API (pino usa sus propios nombres de campo, y el nivel es un número: 30 = info, 40 = warn, 50 = error):

```json
{"level":50,"req":{"id":"c60056f2-…","method":"DELETE","url":"/files/ee7a…"},
 "userId":"ec291f4f-…","route":"DELETE /files/:id","res":{"statusCode":500},
 "responseTime":12,"msg":"request errored"}
```

**3. Sentry.** Los logs te lo cuentan todo, pero tienes que ir a buscarlos. Sentry viene a buscarte: cada error 5xx llega con el contexto para reproducirlo.

| Contexto | Qué lleva |
|---|---|
| Stack trace | Fichero y línea donde falló |
| Petición | Ruta, método y la etiqueta `reqId`, el puente con los logs |
| Usuario | Solo su id. Nunca su email ni su token |
| Release | La versión de `package.json`, la misma que el tag desplegado |

Sentry agrupa los errores iguales y avisa cuando aparece uno nuevo o cuando una release reintroduce uno ya resuelto (una regresión). `SENTRY_DSN` es otra variable de entorno, que se configura en cada entorno junto a `SENTRY_ENVIRONMENT` (`staging` o `production`). Sin DSN, la app arranca igual y no envía nada.

**4. Métricas de uso.** Tres tipos:

- **Contador:** solo sube. Lo interesante es a qué ritmo crece.
- **Histograma:** reparte valores en cajones (menos de 50 ms, menos de 100 ms...). Responde mejor que una media, que esconde al usuario que esperó cinco segundos.
- **Gauge:** sube y baja, como un termómetro.

| Métrica | Tipo | Responde a |
|---|---|---|
| `http_requests_total` | Contador | ¿Cuánto tráfico tiene cada ruta? |
| `http_request_duration_seconds` | Histograma | ¿Qué ruta es lenta? |
| `http_errors_total` | Contador | ¿Cuántos 5xx hay? |
| `files_uploaded_total` | Contador | ¿Cuánto se sube? |
| `storage_bytes` | Gauge | ¿Cuánto ocupan los ficheros? |

Se exponen en `/metrics` con **prom-client**, en formato Prometheus. **`/metrics` no puede ser público**: cuenta cuánto se usa tu servicio y cuántos errores tiene. Lo protegemos con un token. Las métricas viven en la memoria del proceso y se ponen a cero en cada despliegue: por eso importa el ritmo, no el número.

**5. Depurar en producción: seis pasos.**

1. **Síntoma:** qué ve el usuario o la alerta.
2. **Evidencia:** evento de Sentry, logs por reqId y métricas.
3. **Hipótesis:** una causa concreta que lo explique todo.
4. **Reproducir:** un test que falla igual que producción.
5. **Corregir:** un PR que pasa todo el pipeline.
6. **Verificar:** nuevo tag, y el error deja de llegar.

Los pasos 5 y 6 son el pipeline de la sesión 3: una corrección no tiene atajo. Y el test del paso 4 se queda para siempre.

> **La idea clave:** el agente depura bien cuando le das evidencia, no cuando le das intuiciones. Por eso la observabilidad va antes que el error: el día que falla, ya es tarde para añadirla.

---

## Paso 1 · pino y middleware de ID de petición (8 min)

Crea la rama de hoy desde `develop`:

```bash
git checkout develop
git pull
git checkout -b feature/sesion4
npm test                   # en verde antes de empezar
```

Pídele al agente los logs estructurados:

```text
Vamos a cambiar los console.log por logs estructurados en JSON con pino.
1. Instala pino y pino-http, y pino-pretty como dependencia de desarrollo.
2. Crea src/logger.js: nivel desde una variable LOG_LEVEL validada en config.js (por defecto info; silent en tests), base con el nombre del servicio, y redact con censor "[REDACTADO]" para req.headers.authorization, req.headers.cookie, password y token.
3. Crea src/middleware/requestLogger.js con pino-http:
   - reqId: si la petición trae X-Request-Id y es un UUID válido, reutilízalo; si no, genera uno con crypto.randomUUID(). Devuélvelo siempre en la cabecera X-Request-Id.
   - Nivel: error para 5xx, warn para 4xx, info para el resto.
   - Serializa solo id, método y URL de la petición y el status de la respuesta. Nada de cuerpos ni de cabeceras completas.
   - Añade userId y route, con el patrón de la ruta (DELETE /files/:id), nunca la URL real.
4. Regístralo el primero en app.js. Cambia todos los console.log y console.error por el logger: errorHandler, server.js y migrate.js.
No registres nunca contraseñas, tokens ni el contenido de los ficheros. Ejecuta npm test y npm run lint.
```

¿Por qué no aceptamos cualquier `X-Request-Id`? Porque es texto que viene del cliente y acaba en tus logs. Con un salto de línea y un JSON falso, alguien podría inventarse líneas de log. Un UUID no deja colar nada.

Pruébalo:

```bash
npm run dev | npx pino-pretty
# en otra terminal:
curl -i localhost:3000/health          # mira la cabecera X-Request-Id
```

**Revisa lo que genera.** Lo que más se le escapa al agente:

- [ ] La ruta es el patrón (`/files/:id`), no `req.originalUrl`.
- [ ] No registra `req.headers` enteras (se colaría el token).
- [ ] En tests el nivel es `silent` (si no, la salida de Jest se llena de JSON).
- [ ] No queda ningún `console.error` en el manejador de errores.

> **Si te atascas**, copia el logger y el middleware de la referencia:
> ```bash
> git fetch ref feature/sesion4
> git checkout ref/feature/sesion4 -- src/logger.js src/middleware/requestLogger.js
> ```
> El `app.js` de la referencia ya trae también Sentry y métricas: copia solo la línea del `requestLogger`, o cópialo entero al final del paso 3.

**Resultado:** cada petición deja una línea JSON con su reqId, y la respuesta lo devuelve en `X-Request-Id`.

---

## Paso 2 · Sentry con la release ligada al tag (9 min)

En [sentry.io](https://sentry.io), crea un proyecto con la plataforma **Express**. Al terminar te enseña el DSN (también está en *Settings → Projects → tu proyecto → Client Keys (DSN)*). Cópialo, pero **no lo pegues en el chat del agente**: va en tu `.env` y en Railway.

```text
Integra Sentry con @sentry/node para capturar los errores 5xx.
1. En config.js, SENTRY_DSN (URL, opcional) y SENTRY_ENVIRONMENT (opcional). Una variable vacía cuenta como no definida. Añade RELEASE = "<name>@<version>" leído de package.json.
2. Crea src/instrument.js con Sentry.init: dsn, environment (SENTRY_ENVIRONMENT o NODE_ENV), release, sendDefaultPii: false, tracesSampleRate: 0 y un beforeSend que borre event.user.ip_address. Haz que server.js lo cargue en su primera línea, antes que Express.
3. En app.js, Sentry.setupExpressErrorHandler(app) después de las rutas y antes de nuestro errorHandler. Justo después de requestLogger, un middleware que haga Sentry.setTag('reqId', req.id).
4. En requireAuth, Sentry.setUser con solo el id del usuario. Ni el email ni el token.
5. En server.js, al parar la API, Sentry.close(2000) para enviar los eventos pendientes.
6. Añade las variables nuevas a .env.example, sin valores.
Sin SENTRY_DSN no debe enviarse nada: los tests no lo definen. Ejecuta npm test y npm run lint.
```

Lo importante es **el orden**. Sentry se inicializa antes que Express, porque tiene que «envolverlo» para ver las peticiones. Y su manejador de errores va después de las rutas pero **antes del tuyo**: si el tuyo responde primero, el error no le llega a Sentry. El `setTag('reqId', …)` del punto 3 es lo que une cada evento de Sentry con sus líneas de log.

Pon las variables en los dos entornos de Railway. `--skip-deploys` evita que Railway despliegue al guardarlas: se usarán en el próximo despliegue.

```bash
railway variable set SENTRY_DSN=https://TU-DSN SENTRY_ENVIRONMENT=staging --service api --environment staging --skip-deploys
railway variable set SENTRY_DSN=https://TU-DSN SENTRY_ENVIRONMENT=production --service api --environment production --skip-deploys
```

Basta con un proyecto de Sentry con el mismo DSN en los dos entornos: `SENTRY_ENVIRONMENT` los separa.

**Revisa lo que genera:**

- [ ] `require('./instrument')` está en la **primera línea** de `server.js`.
- [ ] `sendDefaultPii: false`, y `setUser` solo lleva el id.
- [ ] Está el middleware con `Sentry.setTag('reqId', req.id)`.
- [ ] El DSN no aparece en el código: si el agente lo ha escrito, sácalo a la variable.

**Resultado:** los errores 5xx se envían a Sentry con stack trace, ruta, reqId, id del usuario, entorno y release.

---

## Paso 3 · /metrics con prom-client, protegido (6 min)

```text
Añade métricas con prom-client en src/metrics.js, con un Registry propio y las métricas por defecto:
- http_requests_total (contador; method, route, status), http_request_duration_seconds (histograma; method, route), http_errors_total (contador de 5xx; method, route), files_uploaded_total (contador, se incrementa al subir) y storage_bytes (gauge que, al pedir /metrics, calcula SUM(size_bytes) de la tabla files).
- La etiqueta route es el patrón de la ruta (/files/:id), nunca la URL real. Usa la misma función que el logger.
- GET /metrics exige Authorization: Bearer <METRICS_TOKEN>, comparado con crypto.timingSafeEqual. Con otro token, 401. Si METRICS_TOKEN no está definido, la ruta responde 404. Valida en config.js que tenga al menos 16 caracteres.
Añade tests: X-Request-Id distinto en cada respuesta; /metrics da 401 sin token, y con token incluye route="/files/:id" pero nunca el id de un fichero. Ejecuta npm test y npm run lint.
```

Pruébalo en local:

```bash
node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"   # tu METRICS_TOKEN
# ponlo en .env, reinicia npm run dev y:
curl -i localhost:3000/metrics                                    # 401
curl -H "Authorization: Bearer TU_TOKEN" localhost:3000/metrics | grep http_requests_total
```

**Revisa lo que genera:**

- [ ] La etiqueta `route` es el patrón, no `req.originalUrl`. Con la URL, cada id sería una serie nueva y las métricas explotarían. Es lo que comprueba el test de «nunca el id de un fichero».
- [ ] Sin `METRICS_TOKEN`, `/metrics` da 404: nunca queda abierto por descuido.

Pon un token **distinto** en cada entorno (tampoco se comparten), y sube todo con un PR a `develop`. Mientras corre el pipeline, sigue con el paso 4.

```bash
railway variable set METRICS_TOKEN=TOKEN_DE_STAGING --service api --environment staging --skip-deploys
railway variable set METRICS_TOKEN=OTRO_TOKEN_DE_PRODUCCION --service api --environment production --skip-deploys
git add -A
git commit -m "Observabilidad: logs JSON con reqId, Sentry y métricas protegidas"
git push -u origin feature/sesion4
gh pr create --base develop --head feature/sesion4 \
  --title "Sesión 4: observabilidad" --body "pino con reqId, Sentry con release y /metrics con token."
```

> La referencia tiene **27 tests en verde**: los 19 de la sesión 3 y 8 nuevos de observabilidad.

**Resultado:** `/metrics` responde 401 sin token y, con token, muestra peticiones y errores por ruta.

---

## Paso 4 · Desplegar el error simulado (8 min)

Ahora provocas un incidente. Imagina que un compañero, con buena intención, ha querido que el log del borrado muestre el nombre del fichero decodificado, y lo ha subido a staging sin pasar por el pipeline.

Crea una rama para el error. **Esta rama nunca se integra.**

```bash
git checkout -b demo/error-borrado     # sale de feature/sesion4
```

```text
Es un ejercicio de clase: necesito introducir un error a propósito. No lo corrijas ni añadas tests.
En el controlador de borrado (remove en files.controller.js): antes de borrar, busca el fichero con findOwned(req.user.id, id) y escribe un log info "Borrando fichero" con fileId y name: decodeURIComponent(file.name), con el comentario "Algunos clientes mandan el nombre codificado (%20...): lo decodificamos para el log". Después bórralo por su id.
```

> **Si el agente se niega o lo hace distinto** (por ejemplo, con un try/catch que evita el error), copia el controlador de la referencia:
> ```bash
> git fetch ref demo/error-borrado
> git checkout ref/demo/error-borrado -- src/controllers/files.controller.js
> ```

```bash
npm test                                # en verde: ningún test usa un "%" en el nombre
git commit -am "Log con el nombre del fichero al borrar"
railway up --service api --environment staging
```

Fíjate: **los tests pasan**. Y este despliegue es justo lo que el pipeline prohíbe: `railway up` desde el portátil. Lo haces a propósito para simular el incidente, y por eso va a staging y no a producción.

Mientras Railway despliega (1 o 2 minutos), comprueba que tu PR del paso 3 está en verde.

**Resultado:** staging tiene la versión con el error, y tu PR de observabilidad sigue su camino.

---

## Paso 5 · Diagnóstico con el agente: logs y Sentry (9 min)

**Síntoma.** Un usuario dice que no puede borrar su informe. Haz lo mismo que él, contra staging:

```bash
B=https://TU-URL-DE-STAGING.up.railway.app
curl -s -X POST $B/auth/register -H 'Content-Type: application/json' -d '{"email":"ana@demo.dev","password":"contraseña-segura"}'
T=$(curl -s -X POST $B/auth/login -H 'Content-Type: application/json' -d '{"email":"ana@demo.dev","password":"contraseña-segura"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
echo hola > "informe 100%.txt"
ID=$(curl -s -X POST $B/files -H "Authorization: Bearer $T" -F 'file=@"informe 100%.txt"' | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')
curl -i -X DELETE $B/files/$ID -H "Authorization: Bearer $T"     # 500 y X-Request-Id
```

Un 500 con «Error interno del servidor». Al usuario no le cuentas nada más, y está bien. Pero tienes la cabecera `X-Request-Id`. Apúntala.

**Evidencia.** Busca en tres sitios:

1. **Sentry → Issues.** Aparece un issue nuevo: `URIError: URI malformed` en `files.controller.js`. Ábrelo y busca la *transaction* `DELETE /files/:id`, el usuario (solo su id), el entorno `staging`, la release y la etiqueta `reqId`, que coincide con tu `X-Request-Id`. La cabecera Authorization sale como `[Filtered]`, y no hay IP.

2. **Logs de esa petición:**

   ```bash
   railway logs --service api --environment staging --lines 200 --filter "PEGA-AQUÍ-EL-X-REQUEST-ID"
   ```

   Verás dos líneas con el mismo `req.id` y `"level":50`: «Error no controlado», con el `URIError` y su stack, y «request errored», con la ruta, tu `userId` y el `statusCode` 500. Si el filtro no devuelve nada, pega el reqId en el buscador de logs del panel de Railway.

3. **Métricas:**

   ```bash
   curl -s -H "Authorization: Bearer TOKEN_DE_STAGING" $B/metrics | grep -E "^http_errors_total"
   ```

   `http_errors_total{method="DELETE",route="/files/:id"}` sube cada vez que lo reproduces.

Ahora el agente. Dale **evidencia, no intuiciones**, y pídele que se pare después de reproducirlo:

```text
En staging falla el borrado de algunos ficheros. Aquí tienes la evidencia:
- Evento de Sentry: [pega el título, el stack trace y la ruta]
- Logs de esa petición (reqId [pega el id]): [pega las dos líneas JSON]
- Métricas: http_errors_total{method="DELETE",route="/files/:id"} sube cada vez que se reproduce.
Sigue el proceso de depuración: 1) resume la evidencia, 2) propón UNA hipótesis concreta que lo explique todo, 3) escribe un test en tests/observability.test.js que lo reproduzca con varios nombres (incluido "informe 100%.txt") y ejecútalo. PARA ahí y enséñame el test fallando. No corrijas nada todavía.
```

**Hipótesis:** `decodeURIComponent` lanza un `URIError` cuando el nombre tiene un `%` que no forma una secuencia válida. **Reproducir:** el test falla igual que staging, con un 500.

> Con el test de la referencia (tres nombres) sobre la rama con el error salen **2 tests en rojo**: `informe 100%.txt` y `%E0%A4%A.txt` (`expected 204 "No Content", got 500`). El tercero, `año 2025 – versión «final».txt`, pasa: los acentos no son el problema, el `%` sí.

> **Si el agente corrige sin parar**, deshaz el cambio en el código (`git checkout -- src/`) y mira el test fallar primero. Sin reproducir, no sabes si lo has arreglado.

**Resultado:** tienes la causa y un test que la reproduce.

---

## Paso 6 · Corrección por PR y nuevo tag (10 min)

**Corregir.** El error vive en una rama que nunca se integra. Lo que sí va a `develop` es **el test que lo reproduce**: así nadie podrá volver a meterlo sin que el pipeline lo pare. Llévalo a tu feature:

```bash
git stash -u                                   # o haz commit en la rama demo
git checkout feature/sesion4
git checkout stash@{0} -- tests/observability.test.js
npm test                                       # todo en verde: aquí no hay decodeURIComponent
git commit -am "Test de regresión: borrar ficheros con % en el nombre"
git push
gh pr checks --watch
gh pr merge --rebase
```

Si el cambio hubiera llegado a `develop`, ¿cuál sería la corrección? Pregúntaselo al agente. La buena es **no decodificar nada y que el log lleve solo el id** (`req.log.info({ fileId }, 'Fichero borrado')`). El nombre del fichero lo escribe el usuario y no hace falta en el log.

**Release.** Igual que en la sesión 3. La versión de `package.json` es la release que verás en Sentry: por eso la subes.

```bash
git fetch origin
git checkout -b release/1.1.0 origin/develop
npm version 1.1.0 --no-git-tag-version
git commit -am "Versión 1.1.0"
git rebase origin/main
git push -u origin release/1.1.0
gh pr create --base main --head release/1.1.0 --title "Release 1.1.0" --body "Observabilidad: logs, Sentry y métricas."
gh pr checks --watch
gh pr merge --rebase                           # → staging.yml despliega main en staging
```

**Verificar.** El despliegue de `main` sustituye en staging a tu rama con el error. Repite el borrado: ahora da **204**, y en Sentry no llega nada nuevo. Después, el tag y producción:

```bash
curl -i -X DELETE $B/files/$ID -H "Authorization: Bearer $T"     # ahora 204
git fetch origin
git tag -a v1.1.0 origin/main -m "Versión 1.1.0: observabilidad"
git push origin v1.1.0                          # → production.yml, con aprobación
```

Aprueba el despliegue en *Actions* (*Review deployments*). A partir de ahora, los errores de producción llegan a Sentry con la release `1.1.0`, que es exactamente el tag `v1.1.0`.

**Fallos típicos:**

- Staging sigue dando 500 después de integrar: el workflow *Staging* aún no ha terminado, o ha fallado. Míralo en *Actions*.
- La API no arranca en Railway: `METRICS_TOKEN` tiene menos de 16 caracteres o `SENTRY_DSN` no es una URL. `config.js` lo valida al arrancar y el motivo sale en el log de despliegue.
- Sentry no recibe nada: falta `SENTRY_DSN` en ese entorno, o el despliegue es anterior a la variable (la pusiste con `--skip-deploys`).
- `/metrics` da 404 en producción: falta `METRICS_TOKEN` en ese entorno. Es justo lo que tiene que pasar sin token.

**Resultado:** el error está diagnosticado, cubierto por un test y desplegado corregido, y la versión 1.1.0 está en producción.

---

## La demo final

La entrega del proyecto es **un vídeo de unos 3 minutos** en el que enseñas el recorrido completo de un cambio. La fecha y el sitio de entrega te los da el profesor. En clase, dos o tres compañeros lo hacen en directo.

1. **Abrir un PR:** los checks en verde, la auditoría y la review del agente.
2. **Integrar la release:** el merge a `main` y el workflow que despliega en staging.
3. **Crear el tag:** `v*` sobre `main` y la aprobación del despliegue a producción.
4. **Provocar un error:** síguelo en los logs (por su reqId), en Sentry (con su release) y en `/metrics`.

En 3 minutos no da tiempo a explicar el código: **enseña el recorrido** y explica con tu voz qué hace cada pieza. Se valora que los cuatro pasos funcionen y que sepas explicarlos, por ejemplo: qué pasaría si quitaras el check del agente, por qué el tag va después de integrar o por qué la ruta de las métricas es el patrón y no la URL.

---

## Cierre

### Lista de cierre

Has terminado el proyecto si puedes marcar las cuatro:

- [ ] Los logs de producción son JSON y cada línea lleva su ID de petición.
- [ ] Una excepción aparece en Sentry con usuario, ruta y release.
- [ ] `/metrics` muestra peticiones y errores por endpoint.
- [ ] El error simulado está diagnosticado, corregido y cubierto por un test.

Si no te da tiempo, parte de la rama [`feature/sesion4`](https://github.com/lorenzoflores/proyecto4/tree/feature/sesion4) de referencia.

### De tu ordenador a producción

**Especificar, asegurar, contenerizar, automatizar y observar.** Lo has hecho con una API de ficheros, pero los pasos son los mismos para cualquier aplicación que quieras llevar de tu ordenador a producción. El agente ha trabajado contigo en todos: escribiendo el código, auditando la seguridad, revisando cada PR y leyendo la evidencia de un error. Pero quien decide siempre eres tú: qué se integra, qué se despliega y cuándo se crea el tag.
