# API de gestión de ficheros (Actividad 4)

API REST en Node.js/Express + PostgreSQL para que cada usuario suba, liste,
descargue y borre **sus propios** ficheros. La especificación completa
(contratos, códigos de error y criterios de aceptación) está en
[`SPEC.md`](SPEC.md). Las guías de cada sesión están en [`docs/guias/`](docs/guias/).

## Entornos

| Entorno    | API                                                              | Frontend de demo                                                                  | Se despliega desde          |
|------------|------------------------------------------------------------------|-----------------------------------------------------------------------------------|-----------------------------|
| Staging    | https://actividad4-api-gestion-de-ficheros-staging.up.railway.app    | https://jesusfdezgallardo.github.io/actividad4-api-gestion-de-ficheros/staging/    | push a `develop`            |
| Producción | https://actividad4-api-gestion-de-ficheros-production.up.railway.app | https://jesusfdezgallardo.github.io/actividad4-api-gestion-de-ficheros/production/ | tag `v*` que esté en `main` |

El frontend de demo es un `index.html` publicado con GitHub Pages desde la
rama `frontend-demo`. Llama a la API desde otro origen gracias a la variable
`CORS_ORIGIN` (ver [CORS](#cors)).

## Endpoints

| Método | Ruta             | Auth | Qué hace                                                  |
|--------|------------------|------|-----------------------------------------------------------|
| GET    | `/health`        | No   | Devuelve `{"status":"ok"}`                                |
| POST   | `/auth/register` | No   | Crea un usuario (`email`, `password` de 8 caracteres o más) |
| POST   | `/auth/login`    | No   | Devuelve `{"token":"<jwt>"}` (caduca en 1 h por defecto)  |
| POST   | `/files`         | Sí   | Sube un fichero (multipart, campo `file`)                 |
| GET    | `/files`         | Sí   | Lista tus ficheros, del más reciente al más antiguo       |
| GET    | `/files/:id`     | Sí   | Descarga el fichero                                       |
| DELETE | `/files/:id`     | Sí   | Borra el fichero                                          |

"Auth: Sí" significa que hay que enviar la cabecera `Authorization: Bearer <token>`.

### ¿Los ficheros se vinculan a un usuario?

Sí. Cada fichero se guarda con el `user_id` de quien lo sube (tabla `files`,
clave ajena a `users`), y todas las operaciones filtran por ese usuario:

- `GET /files` solo lista **tus** ficheros.
- Si pides o borras el fichero de otro usuario, la API responde **404**,
  igual que si no existiera. Así no revela qué ficheros tienen los demás.
- Si se borra un usuario de la base de datos, sus ficheros se borran con él
  (`ON DELETE CASCADE`).

Por eso, si dos personas prueban con usuarios distintos, cada una solo ve lo suyo.

### Reglas de subida

- Tamaño máximo: **10 MB** (10 485 760 bytes). Si es mayor, la API responde **413**.
- Tipos permitidos: **PNG, JPEG, PDF y texto plano**. El tipo se detecta por
  el contenido, no por la extensión ni por el `Content-Type`. Cualquier otro
  tipo (GIF, ZIP, un `.exe` renombrado a `.pdf`…) devuelve **415**.

## Manual de pruebas

### Usuarios de prueba

**Staging:** ya existe un usuario de prueba.

| Email            | Contraseña  |
|------------------|-------------|
| `admin@admin.es` | `Admin1234` |

Es solo para staging. No reutilices esta contraseña en ningún otro sitio.

**Producción:** no hay usuario de prueba. **Crea el tuyo** con
*Registrarse* en el frontend o con `POST /auth/register` (ver más abajo).
Usa un email y una contraseña propios (8 caracteres como mínimo).

### Opción A: desde el navegador (frontend de demo)

1. Abre el frontend del entorno:
   - Staging: https://jesusfdezgallardo.github.io/actividad4-api-gestion-de-ficheros/staging/
   - Producción: https://jesusfdezgallardo.github.io/actividad4-api-gestion-de-ficheros/production/

   La URL de la API ya viene puesta y bloqueada, con una etiqueta del entorno.
2. **Entra:**
   - En staging, inicia sesión con `admin@admin.es` / `Admin1234`.
   - En producción, primero **regístrate** con tu email y contraseña y luego inicia sesión.
3. **Sube** un PNG, JPEG, PDF o `.txt` de menos de 10 MB. Debe aparecer en la lista.
4. **Descarga** el fichero desde la lista y comprueba que se abre bien.
5. **Bórralo.** Debe desaparecer de la lista.
6. **Casos de error** que conviene probar:
   - Subir un GIF o un ZIP: la API responde 415 (tipo no permitido).
   - Subir un fichero de más de 10 MB: la API responde 413.
   - Iniciar sesión con una contraseña incorrecta: la API responde 401.
   - Registrar un email que ya existe: la API responde 409.
7. **Aislamiento entre usuarios:** registra un segundo usuario, inicia sesión
   con él y comprueba que no ves los ficheros del primero.

### Opción B: con `curl`

Elige el entorno:

```bash
API=https://actividad4-api-gestion-de-ficheros-staging.up.railway.app
# API=https://actividad4-api-gestion-de-ficheros-production.up.railway.app
```

1. **Comprueba que está viva:**

   ```bash
   curl -s $API/health
   # {"status":"ok"}
   ```

2. **Regístrate** (solo en producción o para crear un usuario nuevo):

   ```bash
   curl -s -X POST $API/auth/register \
     -H "Content-Type: application/json" \
     -d '{"email":"tu-email@ejemplo.com","password":"TuContraseña"}'
   # 201 {"id":"...","email":"tu-email@ejemplo.com"}
   ```

3. **Inicia sesión** y guarda el token:

   ```bash
   TOKEN=$(curl -s -X POST $API/auth/login \
     -H "Content-Type: application/json" \
     -d '{"email":"admin@admin.es","password":"Admin1234"}' \
     | sed -E 's/.*"token":"([^"]+)".*/\1/')
   echo $TOKEN
   ```

   En producción, pon tu email y tu contraseña en lugar de los de staging.

4. **Sube un fichero:**

   ```bash
   echo "hola desde curl" > prueba.txt
   curl -s -X POST $API/files -H "Authorization: Bearer $TOKEN" -F "file=@prueba.txt"
   # 201 {"id":"<uuid>","name":"prueba.txt","size":16,"mimeType":"text/plain","createdAt":"..."}
   ```

5. **Lista tus ficheros:**

   ```bash
   curl -s $API/files -H "Authorization: Bearer $TOKEN"
   ```

6. **Descárgalo** (usa el `id` que devolvió la subida):

   ```bash
   curl -s -OJ $API/files/<id> -H "Authorization: Bearer $TOKEN"
   ```

7. **Bórralo:**

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -X DELETE $API/files/<id> -H "Authorization: Bearer $TOKEN"
   # 204
   ```

Si una llamada a `/files` devuelve 401, el token ha caducado (dura 1 h por
defecto). Repite el paso 3 para obtener uno nuevo.

## CORS

Desde la versión **v1.1.0** la API admite un frontend en otro origen:

- `CORS_ORIGIN` es opcional. Si no se define, no se añaden cabeceras CORS.
- Si se define, solo se acepta ese origen exacto (nunca `*`) y se expone la
  cabecera `X-Request-Id`.
- Con CORS activo, `Cross-Origin-Resource-Policy` pasa de `same-origin` a
  `cross-origin`. Con `same-origin`, el navegador bloquea la respuesta aunque
  CORS esté bien configurado.

En staging y en producción, `CORS_ORIGIN=https://jesusfdezgallardo.github.io`.

Para comprobar que CORS está activo:

```bash
curl -si $API/health -H "Origin: https://jesusfdezgallardo.github.io" | grep -i -E "access-control|cross-origin-resource"
# access-control-allow-origin: https://jesusfdezgallardo.github.io
# cross-origin-resource-policy: cross-origin
```

### Si el frontend dice "No se ha podido conectar con la API"

Lanza el `curl` anterior y mira qué devuelve:

- **No responde nada:** la API no está desplegada o la URL es incorrecta.
- **Responde, pero sin `access-control-allow-origin`:** comprueba primero
  que `CORS_ORIGIN` esté definida en Railway. Si lo está, el código
  desplegado no incluye CORS. Mira de dónde viene el último despliegue con
  `railway deployment list --json`:
  - En **staging** solo debe desplegar el workflow, que hace `railway up`
    desde `develop`. Si el servicio tiene en *Settings → Source* el
    auto-deploy de otra rama, esa rama pisa el despliegue. Desconéctalo y
    relanza el workflow de staging.
  - En **producción** solo se despliega con un tag `v*` que esté en `main`.
    Integra `develop` en `main` con una PR, crea el tag y súbelo con
    `git push origin vX.Y.Z`. Crear el tag solo en local no despliega nada.

## Desarrollo local

Requisitos: Docker (o Node 22 y PostgreSQL 16).

```bash
cp .env.example .env        # rellena al menos JWT_SECRET (32 caracteres como mínimo)
docker compose up -d --build
curl -s http://localhost:3000/health
```

Las migraciones se aplican al arrancar el contenedor. Sin Docker:
`npm ci && npm run migrate && npm run dev`.

Tests y lint:

```bash
npm test
npm run lint
```

Todas las variables de entorno están explicadas en [`.env.example`](.env.example).

## Flujo de ramas y despliegue

1. Rama `feature/...` desde `develop` y PR hacia `develop`. El CI ejecuta lint,
   tests, la build de la imagen, la auditoría de dependencias, la búsqueda de
   secretos y la revisión de Claude.
2. El merge en `develop` despliega en **staging** y comprueba `/health`.
3. PR de `develop` a `main`.
4. Un tag `vX.Y.Z` sobre `main` despliega en **producción**:

   ```bash
   git checkout main && git pull
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
