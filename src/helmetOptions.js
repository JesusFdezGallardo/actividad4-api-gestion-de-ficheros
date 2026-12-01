'use strict';

// Opciones de helmet para la app (función pura, sin Express ni estado: fácil de testear).
//
// Cross-Origin-Resource-Policy: same-origin (el valor por defecto de helmet) hace que el
// navegador bloquee la lectura de la respuesta desde otro origen aunque CORS esté bien
// configurado. Con CORS_ORIGIN activo hace falta "cross-origin" para que el frontend de
// demo pueda leerla; no hay cookies de sesión que proteger con la política más estricta.
function helmetOptions(corsOrigin) {
  return { crossOriginResourcePolicy: { policy: corsOrigin ? 'cross-origin' : 'same-origin' } };
}

module.exports = { helmetOptions };
