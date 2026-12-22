import { expect, test } from '@playwright/test';
import { clearFirebaseEmulators, getE2EProjectId } from './support/emulatorCleanup.js';
import { TEST_PASSWORD, uniqueId } from './support/firebaseHarness.js';

test('la API de IA exige App Check antes de procesar la solicitud autenticada', async ({ request }) => {
  expect(getE2EProjectId()).toMatch(/^demo-/);
  await clearFirebaseEmulators();
  const signup = await request.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key', {
    data: { email: `${uniqueId('app-check')}@gemailla-e2e.test`, password: TEST_PASSWORD, returnSecureToken: true },
  });
  expect(signup.ok()).toBe(true);
  const { idToken } = await signup.json();

  for (const [token, expectedError] of [[null, 'App Check requerido.'], ['invalid-app-check', 'App Check inválido.']]) {
    const headers = { Authorization: `Bearer ${idToken}` };
    if (token) headers['X-Firebase-AppCheck'] = token;
    const response = await request.post('/api/ai', { headers, data: {} });
    expect(response.status()).toBe(401);
    expect((await response.json()).error).toBe(expectedError);
  }

  // El token local solo se admite en el emulador demo. El prompt vacío
  // permite comprobar que pasó App Check sin llamar al proveedor de IA.
  const accepted = await request.post('/api/ai', {
    headers: { Authorization: `Bearer ${idToken}`, 'X-Firebase-AppCheck': 'firebase-emulator-app-check' },
    data: {},
  });
  expect(accepted.status()).toBe(400);
  expect((await accepted.json()).error).toBe('El campo prompt es obligatorio.');
});
