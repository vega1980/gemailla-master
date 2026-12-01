import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { getE2EProjectId } from './support/emulatorCleanup.js';
import { setActiveCompanyClaims, signInWithCompany, uniqueId } from './support/firebaseHarness.js';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { getApps, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

test('ERP saves a transaction while client audit requests are unavailable', async ({ page }) => {
  const companyId = uniqueId('erp');
  const user = await signInWithCompany(page, {
    email: `${companyId}@gemailla-e2e.test`,
    companyId,
    companyName: 'Empresa prueba ERP',
  });
  await setActiveCompanyClaims(page, { userUid: user.uid, companyId });
  await page.route('**/*', async route => {
    const request = route.request();
    if (request.method() === 'POST' && /appendAuditLog/.test(request.url() + (request.postData() || ''))) {
      await route.fulfill({ status: 503 });
      return;
    }
    await route.continue();
  });

  await page.goto('/erp');
  await page.getByRole('button', { name: 'Nueva Transacción', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('0.00').fill('1000');
  await dialog.getByPlaceholder('Descripción...').fill('Ingreso persistente');
  await dialog.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Ingreso persistente', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Ingreso persistente', { exact: true })).toBeVisible();

  const db = getFirestore(getApps()[0] || initializeApp({ projectId: getE2EProjectId() }));
  const rows = await db.collection('transactions').where('companyId', '==', companyId).get();
  expect(rows.docs.map(row => row.data())).toEqual([
    expect.objectContaining({ ownerUid: user.uid, companyId, amount: 1000 }),
  ]);
});
