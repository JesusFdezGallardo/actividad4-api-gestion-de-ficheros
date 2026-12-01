'use strict';

const { helmetOptions } = require('../src/helmetOptions');

describe('helmetOptions', () => {
  test('sin origen de CORS, Cross-Origin-Resource-Policy es same-origin', () => {
    expect(helmetOptions(undefined)).toEqual({
      crossOriginResourcePolicy: { policy: 'same-origin' },
    });
  });

  test('con un origen de CORS configurado, pasa a cross-origin', () => {
    expect(helmetOptions('https://mi-frontend.example.com')).toEqual({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    });
  });
});
