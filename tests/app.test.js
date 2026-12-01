'use strict';

const request = require('supertest');
const app = require('../src/app');
const { config } = require('../src/config');
const { pool } = require('../src/db/pool');

afterAll(() => pool.end());

describe('Comportamiento transversal de la app', () => {
  test('F-02: una ruta inexistente responde 404 NOT_FOUND con el formato estándar', async () => {
    const res = await request(app).get('/no-existe');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
  });

  test('F-03: un error no controlado responde 500 INTERNAL_ERROR sin la traza ni el mensaje interno', async () => {
    const spy = jest.spyOn(pool, 'query').mockRejectedValueOnce(new Error('detalle interno de la BD'));

    try {
      const res = await request(app)
        .post('/auth/login')
        .send({ email: 'ana@example.com', password: 'secreta123' });

      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: expect.any(String) } });
      expect(JSON.stringify(res.body)).not.toMatch(/\n\s+at |detalle interno/);
    } finally {
      spy.mockRestore();
    }
  });

  test('un JSON mal formado responde 400 VALIDATION_ERROR sin stack trace', async () => {
    const res = await request(app)
      .post('/health')
      .set('Content-Type', 'application/json')
      .send('{"roto":');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_ERROR', message: expect.any(String) } });
    expect(JSON.stringify(res.body)).not.toMatch(/\n\s+at /);
  });

  test('un JSON de más de 100 KB responde 413 PAYLOAD_TOO_LARGE sin stack trace', async () => {
    const res = await request(app)
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'ana@example.com', password: 'a'.repeat(101 * 1024) }));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: { code: 'PAYLOAD_TOO_LARGE', message: expect.any(String) } });
    expect(JSON.stringify(res.body)).not.toMatch(/\n\s+at /);
  });

  test('aplica TRUST_PROXY de la configuración (0 por defecto: no se confía en ningún proxy)', () => {
    expect(app.get('trust proxy')).toBe(config.trustProxy);
    expect(config.trustProxy).toBe(0);
  });

  test('helmet añade cabeceras de seguridad y oculta X-Powered-By', async () => {
    const res = await request(app).get('/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  test('sin CORS_ORIGIN no se envían cabeceras CORS (solo peticiones del mismo origen)', async () => {
    const res = await request(app).get('/health').set('Origin', 'https://otro-origen.example.com');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('sin CORS_ORIGIN, Cross-Origin-Resource-Policy es same-origin (valor seguro por defecto)', async () => {
    const res = await request(app).get('/health');

    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
  });
});

// Monta la misma configuración de CORS que app.js (origin + exposedHeaders), pero en una app
// mínima sin BD, métricas ni Sentry: evita abrir un segundo pool de conexiones y una segunda app
// completa solo para probar la cabecera, y así no interfiere con los contadores de otros tests.
function appWithCors(origin) {
  const express = require('express');
  const cors = require('cors');
  const corsApp = express();
  corsApp.use(cors({ origin: (o, cb) => cb(null, o === origin), exposedHeaders: ['X-Request-Id'] }));
  corsApp.get('/health', (req, res) => res.json({ status: 'ok' }));
  corsApp.post('/files', (req, res) => res.status(201).end());
  return corsApp;
}

describe('CORS con CORS_ORIGIN configurado', () => {
  const ORIGIN = 'https://mi-frontend.example.com';
  const corsApp = appWithCors(ORIGIN);

  test('responde Access-Control-Allow-Origin solo para el origen configurado', async () => {
    const permitido = await request(corsApp).get('/health').set('Origin', ORIGIN);
    expect(permitido.headers['access-control-allow-origin']).toBe(ORIGIN);

    const otro = await request(corsApp).get('/health').set('Origin', 'https://otro.example.com');
    expect(otro.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('expone X-Request-Id al frontend y responde la petición preflight', async () => {
    const res = await request(corsApp).get('/health').set('Origin', ORIGIN);
    expect(res.headers['access-control-expose-headers']).toContain('X-Request-Id');

    const preflight = await request(corsApp)
      .options('/files')
      .set('Origin', ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization');

    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(ORIGIN);
  });
});
