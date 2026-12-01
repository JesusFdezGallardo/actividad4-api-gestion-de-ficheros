'use strict';

// Regresión del error simulado de la sesión 5: un log del borrado que hacía decodeURIComponent
// del nombre del fichero lanzaba URIError ("URI malformed") con un "%" que no forma una
// secuencia válida, y DELETE /files/:id respondía 500 en vez de 204. El nombre lo escribe el
// usuario: el borrado tiene que funcionar con cualquier nombre que la subida haya aceptado.

const request = require('supertest');
const app = require('../src/app');
const { pool, resetDb } = require('./helpers/db');
const { createUser } = require('./helpers/auth');
const { fixtures } = require('./helpers/fixtures');

const auth = (token) => ({ Authorization: `Bearer ${token}` });

let ana;

beforeEach(async () => {
  await resetDb();
  ana = await createUser('ana@example.com');
});

afterAll(() => pool.end());

describe('DELETE /files/:id con nombres que llevan "%"', () => {
  test.each([
    ['informe 100%.txt'], // "%" suelto: decodeURIComponent lanza URIError
    ['%E0%A4%A.txt'], // secuencia de escape incompleta
    ['50%off.txt'], // "%" seguido de caracteres que no son hexadecimales
    ['informe%20final.txt'], // secuencia válida: se guarda tal cual, sin decodificar
    ['año 2026 – resumen.txt'], // acentos y guion largo, sin "%": nunca fue el problema
  ])('borra "%s" con 204 y deja de existir', async (name) => {
    const { status, body: file } = await request(app)
      .post('/files')
      .set(auth(ana.token))
      .attach('file', fixtures.text, name);
    expect(status).toBe(201);
    expect(file.name).toBe(name);

    const res = await request(app).delete(`/files/${file.id}`).set(auth(ana.token));

    expect(res.status).toBe(204);
    expect((await request(app).get(`/files/${file.id}`).set(auth(ana.token))).status).toBe(404);
    const list = await request(app).get('/files').set(auth(ana.token));
    expect(list.body.files).toEqual([]);
  });
});
