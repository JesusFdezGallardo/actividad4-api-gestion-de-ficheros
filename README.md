# Frontend de demo

Un único `index.html` (sin dependencias) que consume la API de
[`actividad4-api-gestion-de-ficheros`](https://github.com/JesusFdezGallardo/actividad4-api-gestion-de-ficheros)
desde el navegador: registro, login, subir, listar, descargar y borrar ficheros.

Esta rama existe solo para servirlo con GitHub Pages y está desconectada de
`develop`/`main`: la API en sí no incluye interfaz web (ver `SPEC.md` en la
rama principal, sección "Qué NO hace"). Este frontend solo la consume desde
otro origen, usando la variable opcional `CORS_ORIGIN` de la API.

## URLs

- General (eliges la API a mano): https://jesusfdezgallardo.github.io/actividad4-api-gestion-de-ficheros/
- Staging (ya apunta a staging): https://jesusfdezgallardo.github.io/actividad4-api-gestion-de-ficheros/staging/
- Producción (ya apunta a producción): https://jesusfdezgallardo.github.io/actividad4-api-gestion-de-ficheros/production/

Las dos últimas son páginas de redirección (`?api=...&env=...`) que fijan la
API base: el campo sale bloqueado y con una etiqueta del entorno. Comparten
origen con la general (`https://jesusfdezgallardo.github.io`), así que no
hace falta ningún `CORS_ORIGIN` adicional por entorno.

## Usar (URL general)

1. Abre la página publicada.
2. En **URL base de la API**, pon la URL de tu API (local, staging o producción).
3. En esa API, configura `CORS_ORIGIN` con el origen exacto de esta página
   (esquema + host, sin ruta ni barra final): `https://jesusfdezgallardo.github.io`.
