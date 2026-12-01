# Frontend de demo

Un único `index.html` (sin dependencias) que consume la API de
[`actividad4-api-gestion-de-ficheros`](https://github.com/JesusFdezGallardo/actividad4-api-gestion-de-ficheros)
desde el navegador: registro, login, subir, listar, descargar y borrar ficheros.

Esta rama existe solo para servirlo con GitHub Pages y está desconectada de
`develop`/`main`: la API en sí no incluye interfaz web (ver `SPEC.md` en la
rama principal, sección "Qué NO hace"). Este frontend solo la consume desde
otro origen, usando la variable opcional `CORS_ORIGIN` de la API.

## Usar

1. Abre la página publicada (ver *Settings → Pages* del repositorio para la URL).
2. En **URL base de la API**, pon la URL de tu API (local, staging o producción).
3. En esa API, configura `CORS_ORIGIN` con el origen exacto de esta página
   (esquema + host, sin ruta ni barra final), por ejemplo:
   `https://jesusfdezgallardo.github.io`.
