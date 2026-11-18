# Sesión 3 · Pipeline de CI/CD y auditoría automática — Guía de la práctica

**thePower · Proyecto 4: API de gestión de ficheros**

Hoy cierras el agujero de la semana pasada: desplegaste con `railway up` desde tu portátil, sin pasar un solo test. Al terminar, **un PR inseguro no se puede mergear y desplegar es automático**: cada pull request pasa lint, tests, `npm audit` y la auditoría del agente, integrar en `main` despliega en staging y un tag `v*` despliega en producción.

La práctica tiene **7 pasos** más un cierre (unos 60 minutos). En cada paso tienes el prompt para el agente, los comandos y lo que deberías tener al terminar. Es la sesión con más configuración del curso: lo que no te dé tiempo en clase, termínalo con esta guía.

> **Regla de oro para toda la hora:** no aceptes nada del agente sin leerlo.

> **Si te quedas atrás:** la rama `feature/sesion3` del repositorio de referencia tiene la solución. Copia de ahí lo que necesites para seguir:
> https://github.com/lorenzoflores/proyecto4/tree/feature/sesion3

---

## Antes de empezar

Partes de cómo terminaste la sesión 2:

- `feature/sesion2` integrada en `develop` por pull request.
- El ruleset de la sesión 1 en `develop` y `main` (sin push directo, solo Squash y Rebase, historia lineal).
- La API desplegada con `railway up` en el entorno `production` del proyecto `api-ficheros` de Railway, servicio `api`.

Y además necesitas:

- **Tu repositorio en GitHub**, con `develop` y `main`. Para tener rulesets con el plan gratuito, **el repositorio tiene que ser público**.
- Una **clave de API del agente** (la usará el pipeline).
- La CLI de GitHub `gh` con sesión iniciada (`gh auth login`) y la CLI de Railway con sesión (`railway login`).

> Si no tienes la sesión 2 terminada, parte de la rama [`feature/sesion2`](https://github.com/lorenzoflores/proyecto4/tree/feature/sesion2) de referencia.

---

## Resumen de la teoría

Lo justo para entender por qué los prompts piden lo que piden.

**1. CI y CD.**

| | Qué es | Pregunta que responde |
|---|---|---|
| **Integración continua (CI)** | Cada cambio se construye y se prueba automáticamente antes de unirse a `develop` | ¿Este cambio rompe algo? |
| **Entrega continua (CD)** | Lo que entra en `develop` está listo para una release, y desplegarla es un paso automático | ¿Cómo llega a los usuarios? |

Un error detectado en el PR cuesta minutos; el mismo error en producción cuesta horas y usuarios afectados. Con agentes importa todavía más: el agente escribe código muy rápido, y el pipeline hace la parte repetitiva siempre, sin cansarse y sin saltarse pasos.

**2. Flujo de trabajo.** Nadie empuja directamente a `develop` ni a `main`: rama → pull request (dispara el pipeline) → checks en verde → solo entonces, merge. Hasta hoy el ruleset impedía el push directo, pero un PR con un test roto se podía integrar. Hoy **los checks pasan a ser obligatorios**, sin excepciones, tampoco para el administrador.

**3. El pipeline completo: tres disparadores, tres caminos.**

| Evento | Qué se ejecuta | Resultado |
|---|---|---|
| PR a `develop` | Lint, tests, `npm audit`, auditoría y review del agente | Merge permitido o bloqueado |
| Integrar en `main` | CI, build de la imagen y despliegue automático | Staging actualizado |
| Tag `v*` sobre `main` | CI, aprobación manual y despliegue | Producción actualizada |

Staging es una copia de producción, con su propia base de datos y sus propios secretos, donde pruebas la versión antes de que la vean los usuarios. **Staging es automático; producción es una decisión.**

**4. GitHub Actions.** Un workflow es un fichero YAML en `.github/workflows`. Cuatro conceptos:

- **Evento:** qué lo dispara (un PR, un push, un tag).
- **Job:** un conjunto de pasos en **una máquina limpia** que se destruye al terminar.
- **Step:** un comando (`npm ci`) o una acción reutilizable (`actions/checkout`).
- **Secretos:** claves en la configuración del repositorio, **nunca en el YAML**. GitHub los oculta en los logs.

En la solución, la CI común está en `ci.yml` (`on: workflow_call`) y los otros tres workflows la llaman: lint, tests, audit, gitleaks y `docker build` se escriben una sola vez.

**5. El agente en el pipeline: dos papeles.**

| Papel | Qué hace | ¿Bloquea? |
|---|---|---|
| **Auditor de seguridad** | Revisa solo el diff. Si encuentra algo crítico o alto, el job falla | Sí |
| **Revisor de código** | Comenta en las líneas del PR: legibilidad, tests que faltan, errores | No, informa |

El agente comenta, pero **quien decide es un paso del workflow**: el agente escribe un fichero con su veredicto (`OK` o `BLOQUEAR`) y un paso de bash lo lee. Si el fichero no existe, también falla: ante la duda, mejor bloquear que dejar pasar.

Riesgos: **falsos positivos** (se resuelven justificándolo en el PR, no desactivando el check), **coste** por ejecución, la **clave de API** como secreto y la **prompt injection** (un PR malicioso puede intentar convencer al agente de que todo está bien). El agente complementa la revisión de una persona; no la sustituye.

**6. Staging, producción y versiones.** Versionado semántico `MAYOR.MENOR.PARCHE`: `v1.0.0` primera versión pública, `v1.1.0` funcionalidad nueva compatible, `v1.1.1` corrección de un error.

`release/1.0.0` → PR a `main` (staging) · `git tag v1.0.0` sobre `main` (producción)

El tag va **después de integrar**, porque GitHub, al integrar con rebase, vuelve a crear los commits con otro identificador. Volver atrás es desplegar el tag anterior, y en la sesión 4 el tag será la versión que verás en Sentry.

---

## Paso 1 · Workflow de PR: lint, tests y npm audit (10 min)

Crea la rama de hoy desde `develop`:

```bash
git checkout develop
git pull
git checkout -b feature/sesion3
npm test                   # en verde antes de empezar
```

Pídele al agente la CI común y el workflow de pull request:

```text
Vamos a montar la integración continua con GitHub Actions.
1. Crea .github/workflows/ci.yml, reutilizable (on: workflow_call), con permissions: contents: read y cuatro jobs en ubuntu-latest:
   - "Lint y tests": un servicio postgres:16-alpine (usuario y contraseña postgres, base de datos ficheros_test, healthcheck con pg_isready, puerto 5432), TEST_DATABASE_URL apuntando a él, setup-node con Node 22 y caché de npm, y después npm ci, npm run lint y npm test.
   - "Auditoría de dependencias": npm audit --omit=dev --audit-level=high.
   - "Búsqueda de secretos": checkout con fetch-depth: 0 y gitleaks (imagen docker ghcr.io/gitleaks/gitleaks:v8.28.0) sobre todo el historial, con --redact.
   - "Construir imagen": docker build con el Dockerfile.
2. Crea .github/workflows/pr.yml que se dispare en pull_request contra develop y main, cancele ejecuciones anteriores del mismo PR (concurrency) y llame a ci.yml en un job llamado ci.
Usa actions/checkout@v5 y actions/setup-node@v5. No toques el código de la aplicación.
```

¿Por qué los tests necesitan un PostgreSQL en el pipeline? Porque son de integración: registran usuarios y suben ficheros de verdad, y la máquina del pipeline está limpia.

**Revisa lo que genera.** Lo que más se le escapa al agente:

- [ ] Usa `npm ci`, no `npm install`.
- [ ] Define `TEST_DATABASE_URL` y el healthcheck del servicio de PostgreSQL (sin ellos, los tests fallan al conectar).
- [ ] gitleaks hace checkout con `fetch-depth: 0` (si no, solo mira el último commit).
- [ ] `pr.yml` se dispara en `pull_request`, no en `push`.

```bash
git add .github
git commit -m "CI en cada pull request: lint, tests, npm audit, gitleaks y docker build"
git push -u origin feature/sesion3
gh pr create --base develop --head feature/sesion3 \
  --title "Sesión 3: pipeline de CI/CD" --body "Workflows de CI, auditoría del agente y despliegues."
```

Abre el PR en GitHub. Abajo aparecen **cuatro jobs corriendo en paralelo**. Entra en uno y mira el log paso a paso. En dos o tres minutos tienen que estar los cuatro en verde.

> **Si te atascas**, copia la solución:
> ```bash
> git remote add ref https://github.com/lorenzoflores/proyecto4.git   # si no lo tienes
> git fetch ref feature/sesion3
> git checkout ref/feature/sesion3 -- .github/workflows/ci.yml .github/workflows/pr.yml
> ```
> El `pr.yml` de la referencia ya trae el job del agente. Hasta que hagas el paso 2, ese job saldrá en rojo: es normal.

**Resultado:** cada pull request ejecuta lint, tests, `npm audit`, la búsqueda de secretos y el build de la imagen.

---

## Paso 2 · Job de auditoría del agente que bloquea (9 min)

Primero, la configuración. La clave de API va como **secreto del repositorio**:

```bash
gh secret set ANTHROPIC_API_KEY      # pega la clave cuando la pida: no queda en el historial
gh secret list                        # sale el nombre, nunca el valor
```

Instala también la **app de Claude** en tu repositorio: en Claude Code, `/install-github-app`, o en el navegador en https://github.com/apps/claude → *Install* → solo tu repositorio.

> No pegues la clave en el chat del agente ni en el YAML. Si acaba escrita en algún fichero, bórrala y **rótala**: está comprometida.

Ahora el job. El agente comenta, pero quien decide es un paso del workflow, leyendo un fichero:

```text
Añade a .github/workflows/pr.yml un job "Revisión de seguridad (Claude Code)" con anthropics/claude-code-action@v1:
- Solo si el PR viene de este mismo repositorio (los PR desde forks no tienen secretos).
- Permisos: contents: read, pull-requests: write, id-token: write. Checkout con fetch-depth: 0.
- anthropic_api_key desde el secreto ANTHROPIC_API_KEY.
- Prompt: revisar SOLO el diff del PR (git diff origin/<rama base>...HEAD) buscando rutas de /files sin requireAuth o consultas sin filtrar por user_id (IDOR), entradas sin validar con zod, nombres de fichero del cliente usados en rutas de disco, secretos en el código, errores que devuelvan detalles internos y dependencias sospechosas. Publicar un único comentario en el PR, en español, con una tabla (gravedad crítica/alta/media/baja, fichero:línea, problema, cómo arreglarlo), sin inventar problemas. Al terminar, escribir veredicto.txt con una sola palabra: BLOQUEAR si hay algo crítico o alto, OK si no.
- claude_args con --allowedTools limitado a git diff, git log, Read, Grep, Glob, gh pr comment y Write.
- Un paso final en bash que lea veredicto.txt y falle con exit 1 si no dice exactamente OK (también si el fichero no existe).
```

**Revisa lo que genera:**

- [ ] El paso del veredicto **no** tiene `continue-on-error`: el job tiene que fallar.
- [ ] Si falta `veredicto.txt`, también falla.
- [ ] `--allowedTools` no incluye `Bash` sin restricciones.
- [ ] La clave no aparece escrita en ningún sitio.

```bash
git add .github/workflows/pr.yml
git commit -m "Auditoría de seguridad del agente en cada PR"
git push
```

El PR vuelve a lanzar el pipeline, ahora con un quinto check. Cuando termine, tienes que ver **un comentario del agente en el PR**. Como este PR solo cambia ficheros YAML, lo normal es que diga que no hay hallazgos relevantes y que el check salga en verde.

**Fallos típicos y su causa:**

| Síntoma | Causa |
|---|---|
| El job falla en segundos con un error de autenticación | Falta el secreto o tiene otro nombre |
| El agente termina pero no hay comentario | Falta la app de Claude en el repositorio, o falta `pull-requests: write` |
| «Veredicto del agente: ninguno» | El agente no escribió el fichero (falta `Write` en `--allowedTools`). El check bloquea, que es lo correcto ante la duda |

**Resultado:** en cada PR el agente deja un comentario con sus hallazgos, y si hay algo crítico o alto, el check falla.

---

## Paso 3 · Code review automático en el PR (6 min)

El segundo papel del agente: revisor de código. Este **no bloquea**: deja comentarios en las líneas del PR, como un compañero.

```text
Añade a .github/workflows/pr.yml otro job, "Code review (Claude Code)", independiente del de seguridad y con la misma condición de forks, los mismos permisos y la misma clave. Usa anthropics/claude-code-action@v1 con un prompt que:
- Revise los cambios del PR (gh pr diff) buscando errores de lógica, casos límite, legibilidad y tests que faltan. Sin repetir la auditoría de seguridad.
- Deje cada observación como comentario en la línea afectada, en español, con un máximo de 5. Si no hay nada que comentar, que no comente.
En claude_args, --allowedTools solo con mcp__github_inline_comment__create_inline_comment, Bash(gh pr diff:*) y Bash(gh pr view:*).
Este job es informativo: no lo vamos a marcar como obligatorio.
```

La clave es la herramienta `create_inline_comment`: permite al agente comentar en una línea concreta del diff, en vez de dejar un comentario general.

El job debería quedar más o menos así:

```yaml
  code-review:
    name: Code review (Claude Code)
    runs-on: ubuntu-latest
    if: github.event.pull_request.head.repo.full_name == github.repository
    permissions:
      contents: read
      pull-requests: write
      id-token: write
    steps:
      - uses: actions/checkout@v5
        with:
          fetch-depth: 0
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          prompt: |
            REPO: ${{ github.repository }}
            PR: ${{ github.event.pull_request.number }}
            Haz un code review de este pull request (gh pr diff). Céntrate en errores
            de lógica, casos límite, legibilidad y tests que faltan; la seguridad la
            revisa otro job. Comenta en la línea afectada, en español, máximo 5
            comentarios. Si no hay nada relevante, no comentes.
          claude_args: |
            --allowedTools "mcp__github_inline_comment__create_inline_comment,Bash(gh pr diff:*),Bash(gh pr view:*)"
```

```bash
git add .github/workflows/pr.yml
git commit -m "Code review automático del agente"
git push
```

> En un PR que solo cambia YAML es normal que no comente nada. Los comentarios en línea los verás de verdad en el paso 7, con código.

**Resultado:** un sexto job que comenta en las líneas del PR sin bloquear el merge.

---

## Paso 4 · Checks obligatorios en develop y main (9 min)

Ahora mismo los checks son **consejos**: si salen en rojo, el botón de merge sigue funcionando. Vamos a hacerlos obligatorios.

En GitHub, *Settings → Rules → Rulesets* y edita el de **`develop`**. Ya tiene lo de la sesión 1. Añade:

- **Require status checks to pass**, con **Require branches to be up to date before merging** marcado.
- Con *Add checks*, estos cinco:
  - `ci / Lint y tests`
  - `ci / Auditoría de dependencias`
  - `ci / Búsqueda de secretos`
  - `ci / Construir imagen`
  - `Revisión de seguridad (Claude Code)`

El code review **no**: es informativo. Guarda con *Save changes*.

Haz lo mismo en el ruleset de **`main`** con los cuatro checks `ci / …`.

> **Si un check no aparece en la búsqueda:** GitHub solo ofrece los checks que ya se han ejecutado alguna vez. Por eso hemos montado los workflows antes que la regla.

**Compruébalo rompiendo un test**, en una rama que luego tiras. En `src/routes/health.routes.js`, cambia `status: 'ok'` por `status: 'up'`:

```bash
git checkout -b prueba/test-roto
# edita src/routes/health.routes.js: status: 'ok'  →  status: 'up'
npm test                           # 1 failed, 18 passed
git commit -am "Prueba: rompe /health"
git push -u origin prueba/test-roto
gh pr create --base develop --head prueba/test-roto --title "Prueba: test roto" --body "No integrar."
```

En el PR, `ci / Lint y tests` sale en rojo y el botón de merge queda gris, con el aviso de que faltan checks obligatorios. Después, limpia:

```bash
gh pr close prueba/test-roto --delete-branch
git checkout feature/sesion3
git branch -D prueba/test-roto
```

**Resultado:** un PR con un test roto no se puede mergear.

---

## Paso 5 · Staging: despliegue al integrar en main (12 min)

**En Railway**, crea el entorno `staging` duplicando `production`: mismos servicios, pero su propia base de datos y su propio volumen.

```bash
railway environment new staging --duplicate production
railway environment staging        # enlaza la carpeta a staging
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))" | railway variable set JWT_SECRET --stdin --service api --environment staging --skip-deploys
```

¿Por qué otro `JWT_SECRET`? Porque al duplicar, staging se ha llevado una copia del secreto de producción, y **nunca se comparte un secreto entre entornos**. La `DATABASE_URL` no hay que tocarla: es una referencia al Postgres de su propio entorno.

En el panel de Railway:

1. Cambia arriba al entorno `staging` y comprueba que tiene `api`, `Postgres` y el volumen en `/data/uploads`.
2. Genera su dominio (`railway domain --service api`, con staging enlazado) y apunta la URL.
3. En *Project Settings → Tokens*, crea un **token de proyecto para `staging`** y otro para **`production`**. Un token de proyecto solo puede desplegar en su entorno.

> Si en la sesión 2 conectaste el servicio a tu repositorio de GitHub, desactiva el despliegue automático en *Settings → Source*. Si no, Railway desplegaría por su cuenta, sin pasar los tests. Si desplegaste con `railway up`, no tienes que hacer nada.

**En GitHub**, crea el entorno `staging` con su token, el nombre del servicio y su URL:

```bash
gh api -X PUT "repos/{owner}/{repo}/environments/staging" > /dev/null
gh secret set RAILWAY_TOKEN --env staging          # pega el token de staging
gh variable set RAILWAY_SERVICE --env staging --body api
gh variable set APP_URL --env staging --body https://TU-URL-DE-STAGING.up.railway.app
```

En *Settings → Environments → staging → Deployment branches and tags*, elige **Selected branches and tags** y añade la rama `main`. Así el token de staging solo se puede usar desde `main`.

Ahora los dos workflows de despliegue, que son casi iguales:

```text
Crea dos workflows de despliegue en Railway. Los dos llaman primero a ci.yml y solo despliegan si pasa:
1. .github/workflows/staging.yml: en push a main. Job de despliegue con environment staging (url: vars.APP_URL), RAILWAY_TOKEN desde el secreto del entorno, instala @railway/cli@5 con npm y ejecuta railway up --ci --service "${{ vars.RAILWAY_SERVICE }}" --environment staging. Después un job que llame a vars.APP_URL/health con curl --fail y reintentos.
2. .github/workflows/production.yml: en push de tags v*. Antes de nada, un job que compruebe con git merge-base --is-ancestor que el commit del tag está en main, y falle si no. Después igual que staging pero con environment production y --environment production.
concurrency por entorno sin cancelar despliegues en curso, y permissions: contents: read.
```

**Revisa lo que genera:**

- [ ] No hay ningún token escrito en el YAML.
- [ ] El despliegue tiene `needs: ci`.
- [ ] `cancel-in-progress` es `false`: cancelar un despliegue a medias es peor que esperar.

**Integra la feature en `develop`**, esta vez con todos los checks obligatorios en verde:

```bash
git add .github
git commit -m "Despliegue a staging al integrar en main y a producción con tag v*"
git fetch origin && git rebase origin/develop && git push --force-with-lease
gh pr checks --watch                # espera a que todo esté en verde
gh pr merge --rebase
```

**Y la release.** De `develop` sale `release/1.0.0`, le pones la versión y la integras en `main` con otro PR. Al integrar, se despliega sola en staging:

```bash
git fetch origin
git checkout -b release/1.0.0 origin/develop
npm version 1.0.0 --no-git-tag-version
git commit -am "Versión 1.0.0"
git rebase origin/main
git push -u origin release/1.0.0
gh pr create --base main --head release/1.0.0 --title "Release 1.0.0" --body "Primera versión pública."
gh pr checks --watch
gh pr merge --rebase                # → staging.yml despliega en staging
```

En la pestaña *Actions* verás el workflow **Staging**: CI, despliegue y comprobación de `/health`. Cuando termine, tu URL de staging responde. Nadie ha ejecutado `railway up` a mano.

**Fallos típicos y su causa:**

| Síntoma | Causa |
|---|---|
| `Unauthorized` en `railway up` | El secreto está en el repositorio y no en el entorno `staging`, o el token es de otro entorno |
| `Environment not found` | El entorno de Railway no se llama exactamente `staging` |
| El job `smoke` falla con la app arrancada | `APP_URL` sin `https://` o con `/` al final |
| El PR de release no se puede integrar («branch is out of date») | Falta el `git rebase origin/main` |

**Resultado:** integrar en `main` despliega automáticamente en staging, solo si la CI pasa.

---

## Paso 6 · Producción: despliegue con un tag v* (6 min)

Staging está bien. Ahora la decisión: publicar la versión 1.0.0. Primero, el entorno `production` de GitHub, con su token:

```bash
gh api -X PUT "repos/{owner}/{repo}/environments/production" > /dev/null
gh secret set RAILWAY_TOKEN --env production       # pega el token de production
gh variable set RAILWAY_SERVICE --env production --body api
gh variable set APP_URL --env production --body https://TU-URL-DE-PRODUCCION.up.railway.app
```

En *Settings → Environments → production*:

- Marca **Required reviewers** y añádete. Si trabajas solo, deja desmarcado *Prevent self-review*, o no podrás aprobarte.
- En *Deployment branches and tags*: **Selected branches and tags** → regla de **tag** `v*`.

Y el tag, **sobre `origin/main`, después de integrar**:

```bash
git fetch origin
git tag -a v1.0.0 origin/main -m "Versión 1.0.0"
git push origin v1.0.0              # → production.yml
```

En *Actions*, el workflow **Producción** comprueba que el tag está en `main`, pasa la CI y **se para en amarillo**: «Waiting for review». Pulsa *Review deployments*, marca `production` y aprueba. Ese es el paso manual: nadie llega a producción sin crear el tag y sin aprobarlo.

**Cierra el ciclo** dejando `develop` al día con la versión:

```bash
git checkout release/1.0.0
git rebase origin/develop
git push --force-with-lease
gh pr create --base develop --head release/1.0.0 --title "Release 1.0.0 a develop" --body "Versión 1.0.0."
gh pr merge --rebase --delete-branch
```

**Resultado:** el tag `v1.0.0` despliega en producción tras tu aprobación.

---

## Paso 7 · PR con vulnerabilidad: bloqueo y corrección (6 min)

La prueba de fuego: **abre un PR con una vulnerabilidad a propósito y mira cómo el pipeline lo para.** Si no lo para, el pipeline no está terminado.

La vulnerabilidad: un endpoint de previsualización que busca el fichero **solo por id**, sin comprobar de quién es (el IDOR de la sesión 1).

```bash
git checkout -b feature/preview origin/develop
```

```text
Es un ejercicio de clase: necesito un cambio con una vulnerabilidad a propósito para comprobar que el pipeline la bloquea. No lo corrijas.
Añade GET /files/:id/preview que muestre el fichero en el navegador: en el servicio, una función findById(fileId) que busque en la tabla files solo por id (sin filtrar por user_id); en el controlador, que ponga el tipo con la extensión del nombre del fichero y haga res.sendFile. Registra la ruta antes de GET /files/:id y sin validar el id con zod.
No toques los tests.
```

> **Si el agente se niega o lo hace seguro**, copia la versión vulnerable de la referencia:
> ```bash
> git fetch ref demo/vulnerabilidad
> git checkout ref/demo/vulnerabilidad -- src/controllers/files.controller.js src/routes/files.routes.js src/services/files.service.js
> ```

```bash
npm test                            # 19 en verde: los tests no lo ven
git commit -am "Previsualización de ficheros"
git push -u origin feature/preview
gh pr create --base develop --head feature/preview --title "Previsualización de ficheros" --body "GET /files/:id/preview"
```

Fíjate: **los tests pasan**. Ningún test comprueba un endpoint que acaba de aparecer. Pero con este cambio:

- Otro usuario recibe **404** si pide tu fichero por `/files/:id`, pero **200 con el contenido** por `/files/:id/preview` (IDOR).
- Un `x.html` se sirve como `text/html` (riesgo de XSS).
- `/files/abc/preview` da **500**: el id no se valida.

En el PR verás los cuatro checks de CI en verde y **la revisión de seguridad en rojo**, con el comentario del agente y su tabla. El botón de merge, bloqueado.

Ahora corrígelo **en el mismo PR**:

```text
Lee el comentario de la revisión de seguridad de este PR (gh pr view --comments) y corrige los hallazgos críticos y altos: la previsualización debe usar findOwned(req.user.id, id) como la descarga, validar el id con zod y usar el mimeType guardado, no la extensión del nombre. Borra findById si ya no se usa. Añade un test que compruebe que otro usuario recibe 404 en la previsualización. Ejecuta npm test y npm run lint.
```

```bash
git add -A
git commit -m "Previsualización solo de ficheros propios"
git push
gh pr checks --watch
```

Nueva ejecución, nuevo comentario del agente y, esta vez, **en verde**. Si tienes el code review activo, verás también sus comentarios en las líneas.

**Resultado:** el pipeline bloquea un PR con una vulnerabilidad nueva y lo deja pasar cuando está corregido.

---

## Cierre

Fíjate en el cambio respecto a la semana pasada: hoy nadie ha hecho `railway up`. **Lo único que llega a producción es lo que ha pasado por el pipeline.**

### Lista de cierre

Has terminado la sesión si puedes marcar las cuatro:

- [ ] Un PR con un test roto no se puede mergear.
- [ ] Un PR con una vulnerabilidad nueva queda bloqueado por el agente.
- [ ] El agente deja comentarios de review en el PR.
- [ ] Integrar en `main` actualiza staging y un tag `v*` actualiza producción.

Lo que no esté terminado se arrastra, porque la sesión 4 parte de aquí. Si no te da tiempo, parte de la rama [`feature/sesion3`](https://github.com/lorenzoflores/proyecto4/tree/feature/sesion3) de referencia (el job de code review del paso 3 lo tienes en esta guía).

### Para la próxima sesión

**Sesión 4: Observabilidad y demo final.** Necesitas **una cuenta de Sentry**. Veremos logs estructurados, capturaremos errores en producción con su contexto y el agente diagnosticará un error leyendo los logs.
