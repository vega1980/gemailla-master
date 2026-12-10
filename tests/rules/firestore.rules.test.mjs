import { beforeEach, describe, it } from 'node:test';
import {
  assertAllowed,
  assertDenied,
  clearFirestore,
  firestoreCommitSet,
  firestoreDelete,
  firestoreGet,
  firestorePatch,
  firestoreSet,
  seedCompany,
} from './rules-test-utils.mjs';

const companyId = 'company-firestore';
const otherCompanyId = 'company-other';
const owner = { uid: 'owner-uid', claims: { email: 'owner@gemailla.test', email_verified: true, companyId, companyRole: 'owner' } };
const director = { uid: 'director-uid', claims: { email: 'director@gemailla.test', email_verified: true, companyId, companyRole: 'director' } };
const admin = { uid: 'admin-uid', claims: { email: 'admin@gemailla.test', email_verified: true, companyId, companyRole: 'admin' } };
const editor = { uid: 'editor-uid', claims: { email: 'editor@gemailla.test', email_verified: true, companyId, companyRole: 'editor' } };
const viewer = { uid: 'viewer-uid', claims: { email: 'viewer@gemailla.test', email_verified: true, companyId, companyRole: 'viewer' } };
const invitado = { uid: 'invitado-uid', claims: { email: 'invitado@gemailla.test', email_verified: true, companyId, companyRole: 'invitado' } };
const inactive = { uid: 'inactive-uid', claims: { email: 'inactive@gemailla.test', email_verified: true, companyId, companyRole: 'editor' } };
const outsider = { uid: 'outsider-uid', claims: { email: 'outsider@gemailla.test', email_verified: true, companyId: otherCompanyId, companyRole: 'admin' } };
const noMembership = { uid: 'no-membership-uid', claims: { email: 'no-membership@gemailla.test', email_verified: true, companyId, companyRole: 'admin' } };
const legacyEmailUser = { uid: 'legacy-new-uid', claims: { email: 'legacy@gemailla.test', email_verified: true, companyId, companyRole: 'director' } };

async function seedFirestoreAcl() {
  await seedCompany({
    companyId,
    ownerUid: owner.uid,
    memberships: [
      { userUid: director.uid, userEmail: director.claims.email, role: 'director', status: 'active' },
      { userUid: admin.uid, userEmail: admin.claims.email, role: 'admin', status: 'active' },
      { userUid: editor.uid, userEmail: editor.claims.email, role: 'editor', status: 'active' },
      { userUid: viewer.uid, userEmail: viewer.claims.email, role: 'viewer', status: 'active' },
      { userUid: invitado.uid, userEmail: invitado.claims.email, role: 'invitado', status: 'active' },
      { userUid: inactive.uid, userEmail: inactive.claims.email, role: 'editor', status: 'archived' },
      {
        id: `${companyId}_legacy_email_only`,
        userEmail: legacyEmailUser.claims.email,
        role: 'director',
        status: 'active',
      },
    ],
  });

  await seedCompany({ companyId: otherCompanyId, ownerUid: 'other-owner-uid' });

  await assertAllowed(firestoreSet('documents/protected-doc', {
    companyId,
    ownerUid: owner.uid,
    title: 'Documento protegido',
    status: 'active',
    contentType: 'application/pdf',
    fileSize: 100,
    storagePath: `companies/${companyId}/documents/protected-doc/file.pdf`,
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: owner.uid,
  }), 'admin protected document seed');

  await assertAllowed(firestoreSet('transactions/protected-tx', {
    companyId,
    ownerUid: owner.uid,
    status: 'confirmed',
    type: 'ingreso',
    amount: 100,
    description: 'Ingreso protegido',
    date: '2026-01-01',
    category: 'ventas',
    paymentMethod: 'transferencia',
  }), 'admin protected transaction seed');

  await assertAllowed(firestoreSet('subscriptions/company-subscription', {
    companyId,
    ownerUid: owner.uid,
    status: 'active',
    plan: 'pro',
  }), 'admin company subscription seed');

  await assertAllowed(firestoreSet('subscriptions/outsider-subscription', {
    ownerUid: outsider.uid,
    status: 'active',
    plan: 'basic',
  }), 'admin user subscription seed');

  await assertAllowed(firestoreSet(`companyEntitlements/${companyId}`, {
    companyId,
    plan: 'pro',
    status: 'active',
    aiAccess: true,
    currentPeriodEnd: '2026-12-31T00:00:00.000Z',
    graceUntil: '2027-01-07T00:00:00.000Z',
    source: 'test',
    updatedAt: '2026-07-11T00:00:00.000Z',
    migrationVersion: 1,
  }), 'admin company entitlement seed');

  await assertAllowed(firestoreSet(`companyEntitlements/${otherCompanyId}`, {
    companyId: otherCompanyId,
    plan: 'pro',
    status: 'active',
    aiAccess: true,
    currentPeriodEnd: '2026-12-31T00:00:00.000Z',
    source: 'test',
    updatedAt: '2026-07-11T00:00:00.000Z',
    migrationVersion: 1,
  }), 'admin other company entitlement seed');

  await assertAllowed(firestoreSet(`companyMetrics/${companyId}`, {
    companyId,
    totalIncome: 1000,
    totalExpenses: 250,
    netCashFlow: 750,
    updatedAt: '2026-07-11T00:00:00.000Z',
  }), 'admin company metrics seed');

  await assertAllowed(firestoreSet(`companyMonthlyMetrics/${companyId}_2026-07`, {
    companyId,
    month: '2026-07',
    totalIncome: 1000,
    totalExpenses: 250,
    netCashFlow: 750,
    updatedAt: '2026-07-11T00:00:00.000Z',
  }), 'admin company monthly metrics seed');

  await assertAllowed(firestoreSet(`companyInvitations/invitation-seed`, {
    companyId,
    userEmail: 'invitee@gemailla.test',
    role: 'viewer',
    status: 'pending',
    tokenHash: 'hash',
  }), 'admin company invitation seed');

  await assertAllowed(firestoreSet('aiUsage/company-usage', {
    companyId,
    tokens: 100,
  }), 'admin company ai usage seed');

  await assertAllowed(firestoreSet('aiUsage/other-company-usage', {
    companyId: otherCompanyId,
    tokens: 200,
  }), 'admin other company ai usage seed');

  await assertAllowed(firestoreSet('aiUsage/usage-without-company', {
    tokens: 300,
  }), 'admin ai usage without company seed');

  await assertAllowed(firestoreSet('aiCostLogs/company-cost-log', {
    companyId,
    estimatedCostUsd: 1.25,
    totalTokens: 1200,
  }), 'admin company ai cost log seed');

  await assertAllowed(firestoreSet('aiAuditLogs/company-audit-log', {
    companyId,
    eventName: 'ai_request_completed',
    status: 'ok',
  }), 'admin company ai audit log seed');

  await assertAllowed(firestoreSet('aiCostLogs/other-company-cost-log', {
    companyId: otherCompanyId,
    estimatedCostUsd: 2.25,
  }), 'admin other company ai cost log seed');

  await assertAllowed(firestoreSet('aiAuditLogs/audit-log-without-company', {
    eventName: 'ai_request_completed',
    status: 'ok',
  }), 'admin ai audit log without company seed');

  await assertAllowed(firestoreSet('aiBudgets/company-budget', {
    companyId,
    dailyLimitUsd: 25,
  }), 'admin company ai budget seed');

  await assertAllowed(firestoreSet('aiBudgets/other-company-budget', {
    companyId: otherCompanyId,
    dailyLimitUsd: 50,
  }), 'admin other company ai budget seed');

  await assertAllowed(firestoreSet('aiBudgets/budget-without-company', {
    dailyLimitUsd: 75,
  }), 'admin ai budget without company seed');
}

async function assertAiFinancialReadAllowed(user, label) {
  await assertAllowed(firestoreGet('aiUsage/company-usage', user), `${label} ai usage read`);
  await assertAllowed(firestoreGet('aiBudgets/company-budget', user), `${label} ai budget read`);
  await assertAllowed(firestoreGet('aiCostLogs/company-cost-log', user), `${label} ai cost log read`);
  await assertAllowed(firestoreGet('aiAuditLogs/company-audit-log', user), `${label} ai audit log read`);
}

async function assertAiFinancialReadDenied(user, label) {
  await assertDenied(firestoreGet('aiUsage/company-usage', user), `${label} ai usage read`);
  await assertDenied(firestoreGet('aiBudgets/company-budget', user), `${label} ai budget read`);
  await assertDenied(firestoreGet('aiCostLogs/company-cost-log', user), `${label} ai cost log read`);
  await assertDenied(firestoreGet('aiAuditLogs/company-audit-log', user), `${label} ai audit log read`);
}

describe('Firestore security rules', () => {
  beforeEach(async () => {
    await clearFirestore();
    await seedFirestoreAcl();
  });


  it('restricts AI financial reads to active company administrators', async () => {
    await assertAiFinancialReadAllowed(owner, 'owner');
    await assertAiFinancialReadAllowed(director, 'director');
    await assertAiFinancialReadAllowed(admin, 'admin');

    await assertAiFinancialReadDenied(editor, 'editor');
    await assertAiFinancialReadDenied(viewer, 'viewer');
    await assertAiFinancialReadDenied(inactive, 'inactive member');
    await assertAiFinancialReadDenied(outsider, 'other company user');
    await assertAiFinancialReadDenied(null, 'anonymous user');
  });

  it('denies AI financial reads for other companies and documents without companyId', async () => {
    await assertDenied(firestoreGet('aiUsage/other-company-usage', admin), 'admin other company ai usage read');
    await assertDenied(firestoreGet('aiBudgets/other-company-budget', admin), 'admin other company ai budget read');
    await assertDenied(firestoreGet('aiCostLogs/other-company-cost-log', admin), 'admin other company ai cost log read');
    await assertDenied(firestoreGet('aiAuditLogs/audit-log-without-company', admin), 'admin ai audit log without company read');
    await assertDenied(firestoreGet('aiUsage/usage-without-company', admin), 'admin ai usage without company read');
    await assertDenied(firestoreGet('aiBudgets/budget-without-company', admin), 'admin ai budget without company read');
  });

  it('keeps AI usage backend-write-only and AI budget writes admin-only', async () => {
    await assertDenied(firestoreSet('aiUsage/client-created-usage', {
      companyId,
      tokens: 100,
    }, admin), 'client ai usage create');
    await assertDenied(firestorePatch('aiUsage/company-usage', {
      companyId,
      tokens: 150,
    }, admin), 'client ai usage update');
    await assertDenied(firestoreDelete('aiUsage/company-usage', admin), 'client ai usage delete');
    await assertDenied(firestoreSet('aiCostLogs/client-created-cost-log', {
      companyId,
      estimatedCostUsd: 1,
    }, admin), 'client ai cost log create');
    await assertDenied(firestoreSet('aiAuditLogs/client-created-audit-log', {
      companyId,
      eventName: 'ai_request_completed',
    }, admin), 'client ai audit log create');

    await assertDenied(firestoreSet('aiBudgets/viewer-created-budget', {
      companyId,
      dailyLimitUsd: 999,
    }, viewer), 'viewer ai budget create');
    await assertDenied(firestorePatch('aiBudgets/company-budget', {
      companyId,
      dailyLimitUsd: 999,
    }, viewer), 'viewer ai budget update');
  });

  it('restricts company entitlements to member reads and backend-only writes', async () => {
    await assertAllowed(firestoreGet(`companyEntitlements/${companyId}`, owner), 'owner entitlement read');
    await assertAllowed(firestoreGet(`companyEntitlements/${companyId}`, director), 'active member entitlement read');
    await assertAllowed(firestoreGet(`companyEntitlements/${companyId}`, viewer), 'viewer entitlement read');

    await assertDenied(firestoreGet(`companyEntitlements/${companyId}`, outsider), 'outsider entitlement read');
    await assertDenied(firestoreGet(`companyEntitlements/${otherCompanyId}`, director), 'member of company A reading company B entitlement');
    await assertDenied(firestoreGet(`companyEntitlements/${companyId}`, null), 'anonymous entitlement read');

    await assertDenied(firestoreSet(`companyEntitlements/client-created`, {
      companyId,
      plan: 'enterprise',
      status: 'active',
      aiAccess: true,
    }, owner), 'frontend entitlement create');
    await assertDenied(firestorePatch(`companyEntitlements/${companyId}`, {
      plan: 'enterprise',
      aiAccess: true,
    }, owner), 'frontend entitlement update');
    await assertDenied(firestoreDelete(`companyEntitlements/${companyId}`, owner), 'frontend entitlement delete');
  });

  it('restricts metric reads to active members and keeps metrics/invitations backend-write-only', async () => {
    await assertAllowed(firestoreGet(`companyMetrics/${companyId}`, owner), 'owner company metrics read');
    await assertAllowed(firestoreGet(`companyMetrics/${companyId}`, viewer), 'viewer company metrics read');
    await assertAllowed(firestoreGet(`companyMonthlyMetrics/${companyId}_2026-07`, director), 'director monthly metrics read');

    await assertDenied(firestoreGet(`companyMetrics/${companyId}`, outsider), 'outsider company metrics read');
    await assertDenied(firestoreGet(`companyMonthlyMetrics/${companyId}_2026-07`, inactive), 'inactive monthly metrics read');

    await assertDenied(firestoreSet(`companyMetrics/client-created`, {
      companyId,
      totalIncome: 999999,
    }, owner), 'frontend company metrics create');
    await assertDenied(firestorePatch(`companyMetrics/${companyId}`, {
      totalIncome: 999999,
    }, owner), 'frontend company metrics update');
    await assertDenied(firestoreDelete(`companyMetrics/${companyId}`, owner), 'frontend company metrics delete');

    await assertDenied(firestoreSet(`companyMonthlyMetrics/${companyId}_2026-08`, {
      companyId,
      month: '2026-08',
      totalIncome: 1,
    }, owner), 'frontend monthly metrics create');
    await assertDenied(firestorePatch(`companyMonthlyMetrics/${companyId}_2026-07`, {
      totalIncome: 1,
    }, owner), 'frontend monthly metrics update');
    await assertDenied(firestoreDelete(`companyMonthlyMetrics/${companyId}_2026-07`, owner), 'frontend monthly metrics delete');
    await assertDenied(firestoreGet('companyInvitations/invitation-seed', owner), 'frontend invitation read');
    await assertDenied(firestoreSet('companyInvitations/client-created', {
      companyId,
      userEmail: 'invitee@gemailla.test',
      status: 'pending',
    }, owner), 'frontend invitation create');
  });

  it('allows a signed-in user without company claims to create a company with their initial owner membership atomically', async () => {
    const newOwner = { uid: 'new-owner-uid', claims: { email: 'new-owner@gemailla.test', email_verified: true } };
    const newCompanyId = 'new-company-bootstrap';

    await assertAllowed(firestoreCommitSet([
      {
        path: `companies/${newCompanyId}`,
        data: {
          name: 'Empresa bootstrap',
          ownerUid: newOwner.uid,
          status: 'active',
          createdBy: newOwner.uid,
        },
      },
      {
        path: `companyMembers/${newCompanyId}_${newOwner.uid}`,
        data: {
          companyId: newCompanyId,
          userUid: newOwner.uid,
          userEmail: newOwner.claims.email,
          role: 'director',
          status: 'active',
          createdBy: newOwner.uid,
        },
      },
    ], newOwner), 'initial company and owner membership bootstrap');
  });

  it('allows the active owner to read and write their company without changing ownerUid', async () => {
    await assertAllowed(firestoreGet(`companies/${companyId}`, owner), 'owner company read');
    await assertAllowed(firestorePatch(`companies/${companyId}`, {
      name: 'Empresa actualizada por owner',
      ownerUid: owner.uid,
      status: 'active',
    }, owner), 'owner company update');
    await assertDenied(firestoreDelete(`companies/${companyId}`, owner), 'owner physical company delete');
  });

  it('allows an active admin to manage permitted resources', async () => {
    await assertAllowed(firestoreSet(`companyMembers/${companyId}_new_viewer`, {
      companyId,
      userUid: 'new-viewer-uid',
      userEmail: 'new-viewer@gemailla.test',
      role: 'viewer',
      status: 'pending',
      createdBy: admin.uid,
    }, admin), 'admin membership invite create');

    await assertAllowed(firestorePatch(`companyMembers/${companyId}_${viewer.uid}`, {
      companyId,
      userUid: viewer.uid,
      userEmail: viewer.claims.email,
      role: 'editor',
      status: 'active',
      updatedBy: admin.uid,
    }, admin), 'admin membership role update');
  });

  it('enforces the complete company membership role-assignment matrix', async () => {
    const scenarios = [
      { actor: owner, role: 'owner', allowed: false },
      { actor: owner, role: 'director', allowed: true },
      { actor: owner, role: 'admin', allowed: true },
      { actor: owner, role: 'editor', allowed: true },
      { actor: owner, role: 'viewer', allowed: true },
      { actor: owner, role: 'invitado', allowed: true },
      { actor: director, role: 'owner', allowed: false },
      { actor: director, role: 'director', allowed: false },
      { actor: director, role: 'admin', allowed: true },
      { actor: director, role: 'editor', allowed: true },
      { actor: director, role: 'viewer', allowed: true },
      { actor: director, role: 'invitado', allowed: true },
      { actor: admin, role: 'owner', allowed: false },
      { actor: admin, role: 'director', allowed: false },
      { actor: admin, role: 'admin', allowed: false },
      { actor: admin, role: 'editor', allowed: true },
      { actor: admin, role: 'viewer', allowed: true },
      { actor: admin, role: 'invitado', allowed: true },
      { actor: editor, role: 'viewer', allowed: false },
      { actor: viewer, role: 'viewer', allowed: false },
      { actor: invitado, role: 'viewer', allowed: false },
    ];

    for (const [index, scenario] of scenarios.entries()) {
      const operation = firestoreSet(`companyMembers/${companyId}_matrix_${index}`, {
        companyId,
        userUid: `matrix-user-${index}`,
        userEmail: `matrix-user-${index}@gemailla.test`,
        role: scenario.role,
        status: 'pending',
        createdBy: scenario.actor.uid,
      }, scenario.actor);
      const message = `${scenario.actor.claims.companyRole} assign ${scenario.role}`;
      if (scenario.allowed) await assertAllowed(operation, message);
      else await assertDenied(operation, message);
    }
  });

  it('restricts owner and director membership assignment to the real company owner', async () => {
    await assertAllowed(firestoreSet(`companyMembers/${companyId}_owner_director_invite`, {
      companyId,
      userUid: 'owner-director-invite-uid',
      userEmail: 'owner-director-invite@gemailla.test',
      role: 'director',
      status: 'pending',
      createdBy: owner.uid,
    }, owner), 'owner director membership invite create');

    await assertDenied(firestoreSet(`companyMembers/${companyId}_admin_director_invite`, {
      companyId,
      userUid: 'admin-director-invite-uid',
      userEmail: 'admin-director-invite@gemailla.test',
      role: 'director',
      status: 'pending',
      createdBy: admin.uid,
    }, admin), 'admin director membership invite create');

    await assertDenied(firestorePatch(`companyMembers/${companyId}_${admin.uid}`, {
      companyId,
      userUid: admin.uid,
      userEmail: admin.claims.email,
      role: 'owner',
      status: 'active',
      updatedBy: admin.uid,
    }, admin), 'admin self-promote membership update');

    await assertDenied(firestorePatch(`companyMembers/${companyId}_${director.uid}`, {
      companyId,
      userUid: director.uid,
      userEmail: director.claims.email,
      role: 'owner',
      status: 'active',
      updatedBy: director.uid,
    }, director), 'director self-promote membership update');
  });

  it('allows an active editor to archive a document without changing protected fields', async () => {
    await assertAllowed(firestoreGet('documents/protected-doc', editor), 'editor document read');
    await assertAllowed(firestorePatch('documents/protected-doc', {
      companyId,
      ownerUid: owner.uid,
      title: 'Documento protegido',
      status: 'archived',
      contentType: 'application/pdf',
      fileSize: 100,
      storagePath: `companies/${companyId}/documents/protected-doc/file.pdf`,
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: owner.uid,
      archivedAt: '2026-01-02T00:00:00.000Z',
      updatedBy: editor.uid,
    }, editor), 'editor document archive');
  });

  it('allows a viewer to read but not write permitted company records', async () => {
    await assertAllowed(firestoreGet('documents/protected-doc', viewer), 'viewer document read');
    await assertDenied(firestorePatch('documents/protected-doc', {
      companyId,
      ownerUid: owner.uid,
      title: 'Viewer no puede escribir',
      status: 'active',
      contentType: 'application/pdf',
      fileSize: 100,
      storagePath: `companies/${companyId}/documents/protected-doc/file.pdf`,
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: owner.uid,
      updatedBy: viewer.uid,
    }, viewer), 'viewer document update');
  });

  it('allows an active director to access permitted company collections', async () => {
    await assertAllowed(firestoreGet('documents/protected-doc', director), 'director document read');

    await assertAllowed(firestoreSet('transactions/director-created-tx', {
      companyId,
      ownerUid: director.uid,
      status: 'confirmed',
      type: 'gasto',
      amount: 25,
      description: 'Gasto director',
      date: '2026-01-01',
      category: 'renta',
      paymentMethod: 'transferencia',
    }, director), 'director transaction create');
    await assertAllowed(firestoreGet('transactions/protected-tx', director), 'director transaction read');
  });

  it('rejects a forged transaction owner and writes to another company', async () => {
    const transaction = {
      companyId,
      ownerUid: director.uid,
      status: 'confirmed',
      type: 'ingreso',
      amount: 1000,
      description: 'Ingreso de prueba',
      date: '2026-01-01',
      category: 'ventas',
      paymentMethod: 'transferencia',
    };

    await assertDenied(firestoreSet('transactions/forged-owner', {
      ...transaction, ownerUid: owner.uid,
    }, director), 'transaction owner must match authenticated UID');
    await assertDenied(firestoreSet('transactions/other-company', {
      ...transaction, companyId: otherCompanyId,
    }, director), 'transaction company must be writable by the actor');
  });

  it('denies reads and writes from unauthenticated requests', async () => {
    await assertDenied(firestoreGet(`companies/${companyId}`, null), 'anonymous company read');
    await assertDenied(firestoreSet('documents/anonymous-doc', {
      companyId,
      ownerUid: 'anonymous',
      title: 'No autenticado',
      status: 'uploading',
      contentType: 'application/pdf',
      fileSize: 100,
    }, null), 'anonymous document create');
  });

  it('denies users from other companies', async () => {
    await seedCompany({ companyId: 'company-foreign', ownerUid: 'foreign-owner-uid', memberships: [
      { userUid: outsider.uid, userEmail: outsider.claims.email, role: 'admin', status: 'active' },
    ] });

    await assertDenied(firestoreGet('documents/protected-doc', outsider), 'other company admin document read');
    await assertDenied(firestorePatch('transactions/protected-tx', {
      companyId,
      ownerUid: owner.uid,
      status: 'confirmed',
      type: 'ingreso',
      amount: 300,
      description: 'Ingreso protegido',
      date: '2026-01-01',
      category: 'ventas',
      paymentMethod: 'transferencia',
    }, outsider), 'other company admin transaction update');
  });

  it('denies editor administration actions', async () => {
    await assertDenied(firestoreSet(`companyMembers/${companyId}_editor_invite`, {
      companyId,
      userUid: 'editor-invite-uid',
      userEmail: 'editor-invite@gemailla.test',
      role: 'viewer',
      status: 'pending',
      createdBy: editor.uid,
    }, editor), 'editor membership invite create');

    await assertDenied(firestorePatch(`companies/${companyId}`, {
      name: 'Editor no administra empresa',
      ownerUid: owner.uid,
      status: 'active',
      updatedBy: editor.uid,
    }, editor), 'editor company update');
  });

  it('denies protected field changes and cross-company writes', async () => {
    await assertDenied(firestorePatch('documents/protected-doc', {
      companyId,
      ownerUid: owner.uid,
      title: 'Intenta cambiar createdAt',
      status: 'active',
      contentType: 'application/pdf',
      fileSize: 100,
      storagePath: `companies/${companyId}/documents/protected-doc/file.pdf`,
      createdAt: '2026-02-01T00:00:00.000Z',
      createdBy: owner.uid,
      updatedBy: editor.uid,
    }, editor), 'editor protected createdAt change');

    await assertDenied(firestorePatch('documents/protected-doc', {
      companyId: otherCompanyId,
      ownerUid: owner.uid,
      title: 'Intenta mover tenant',
      status: 'active',
      contentType: 'application/pdf',
      fileSize: 100,
      storagePath: `companies/${otherCompanyId}/documents/protected-doc/file.pdf`,
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: owner.uid,
      updatedBy: editor.uid,
    }, editor), 'editor cross-company document update');

    await assertDenied(firestoreSet('documents/cross-company-create', {
      companyId: otherCompanyId,
      ownerUid: editor.uid,
      title: 'Alta cruzada no permitida',
      status: 'uploading',
      contentType: 'application/pdf',
      fileSize: 100,
    }, editor), 'editor cross-company document create');
  });

  it('denies protected company data to an inactive member', async () => {
    await assertDenied(firestoreGet('documents/protected-doc', inactive), 'inactive member document read');
    await assertDenied(firestorePatch('transactions/protected-tx', {
      companyId,
      ownerUid: owner.uid,
      status: 'confirmed',
      type: 'ingreso',
      amount: 200,
      description: 'Ingreso protegido',
      date: '2026-01-01',
      category: 'ventas',
      paymentMethod: 'transferencia',
    }, inactive), 'inactive member transaction update');
  });

  it('denies protected company data to a user without membership', async () => {
    await assertDenied(firestoreGet('documents/protected-doc', outsider), 'outsider document read');
    await assertDenied(firestoreSet('documents/outsider-created-doc', {
      companyId,
      ownerUid: outsider.uid,
      title: 'No permitido',
      status: 'active',
      contentType: 'application/pdf',
      fileSize: 100,
      storagePath: `companies/${companyId}/documents/outsider-created-doc/file.pdf`,
    }, outsider), 'outsider document create');
  });

  it('does not allow legacy email-only users to access protected data without a consolidated UID membership', async () => {
    await assertDenied(
      firestoreGet(`companyMembers/${companyId}_legacy_email_only`, legacyEmailUser),
      'legacy email-only user cannot read an email-only membership record',
    );
    await assertDenied(firestoreGet('documents/protected-doc', legacyEmailUser), 'legacy email-only user document read');
    await assertDenied(firestoreGet('transactions/protected-tx', legacyEmailUser), 'legacy email-only user transaction read');
  });

  it('allows UID-based member reads when the auth token has no email claim', async () => {
    const noEmailViewer = { uid: viewer.uid, claims: { email_verified: true, companyId, companyRole: 'viewer' } };

    await assertAllowed(
      firestoreGet(`companyMembers/${companyId}_${viewer.uid}`, noEmailViewer),
      'uid member can read their membership without email claim',
    );
    await assertAllowed(firestoreGet('documents/protected-doc', noEmailViewer), 'uid member can read document without email claim');
    await assertDenied(
      firestoreGet(`companyMembers/${companyId}_legacy_email_only`, noEmailViewer),
      'uid member without email claim cannot read unrelated email-only membership',
    );
  });

  it('allows active members to access company records without a companyId token claim', async () => {
    const editorWithoutCompanyClaim = {
      uid: editor.uid,
      claims: { email: editor.claims.email, email_verified: true },
    };

    await assertAllowed(
      firestoreGet(`companyMembers/${companyId}_${editor.uid}`, editorWithoutCompanyClaim),
      'member without companyId claim can read own membership',
    );
    await assertAllowed(
      firestoreGet('documents/protected-doc', editorWithoutCompanyClaim),
      'member without companyId claim can read company document',
    );
    await assertAllowed(firestorePatch('transactions/protected-tx', {
      companyId,
      ownerUid: owner.uid,
      status: 'confirmed',
      type: 'ingreso',
      amount: 400,
      description: 'Ingreso protegido',
      date: '2026-01-01',
      category: 'ventas',
      paymentMethod: 'transferencia',
    }, editorWithoutCompanyClaim), 'member without companyId claim can update company transaction');
  });

  it('allows company administrators to read AI usage and budgets for their company', async () => {
    for (const [label, user] of [['owner', owner], ['director', director], ['admin', admin]]) {
      await assertAllowed(firestoreGet('aiUsage/company-usage', user), `${label} company ai usage read`);
      await assertAllowed(firestoreGet('aiBudgets/company-budget', user), `${label} company ai budget read`);
    }
  });

  it('denies non-administrators and inactive users from reading AI usage and budgets', async () => {
    for (const [label, user] of [['editor', editor], ['viewer', viewer], ['inactive', inactive], ['no membership', noMembership]]) {
      await assertDenied(firestoreGet('aiUsage/company-usage', user), `${label} company ai usage read`);
      await assertDenied(firestoreGet('aiBudgets/company-budget', user), `${label} company ai budget read`);
    }
  });

  it('denies other-company and anonymous users from reading company AI usage and budgets', async () => {
    await assertDenied(firestoreGet('aiUsage/company-usage', outsider), 'other company admin company ai usage read');
    await assertDenied(firestoreGet('aiBudgets/company-budget', outsider), 'other company admin company ai budget read');
    await assertDenied(firestoreGet('aiUsage/company-usage', null), 'anonymous company ai usage read');
    await assertDenied(firestoreGet('aiBudgets/company-budget', null), 'anonymous company ai budget read');
  });

  it('denies administrators from reading AI usage and budgets outside their company or without companyId', async () => {
    await assertDenied(firestoreGet('aiUsage/other-company-usage', admin), 'admin other company ai usage read');
    await assertDenied(firestoreGet('aiBudgets/other-company-budget', admin), 'admin other company ai budget read');
    await assertDenied(firestoreGet('aiUsage/usage-without-company', admin), 'admin ai usage without company read');
    await assertDenied(firestoreGet('aiBudgets/budget-without-company', admin), 'admin ai budget without company read');
  });

  it('keeps AI usage backend-write-only for clients', async () => {
    await assertDenied(firestoreSet('aiUsage/client-created-usage', {
      companyId,
      tokens: 100,
    }, admin), 'client ai usage create');

    await assertDenied(firestorePatch('aiUsage/company-usage', {
      companyId,
      tokens: 150,
    }, admin), 'client ai usage update');

    await assertDenied(firestoreDelete('aiUsage/company-usage', admin), 'client ai usage delete');
  });

  it('keeps viewers from creating or modifying AI budgets', async () => {
    await assertDenied(firestoreSet('aiBudgets/viewer-budget', {
      companyId,
      dailyLimitUsd: 999,
    }, viewer), 'viewer ai budget create');

    await assertDenied(firestorePatch('aiBudgets/company-budget', {
      companyId,
      dailyLimitUsd: 999,
    }, viewer), 'viewer ai budget update');
  });

  it('blocks user profile role escalation and keeps AI/audit writes backend-only', async () => {
    await assertAllowed(firestoreSet(`users/${viewer.uid}`, {
      displayName: 'Viewer seguro',
      createdBy: viewer.uid,
    }, viewer), 'viewer user profile create without role');

    await assertDenied(firestoreSet(`users/${editor.uid}`, {
      displayName: 'Editor admin falso',
      role: 'admin',
      createdBy: editor.uid,
    }, editor), 'user profile create with role');

    await assertDenied(firestorePatch(`users/${viewer.uid}`, {
      displayName: 'Viewer escalado',
      role: 'admin',
      updatedBy: viewer.uid,
    }, viewer), 'user profile role escalation update');

    await assertDenied(firestoreSet('auditLogs/client-created-log', {
      companyId,
      action: 'client-write',
      createdBy: admin.uid,
    }, admin), 'client audit log write');

    await assertDenied(firestoreSet('aiUsage/client-created-usage', {
      companyId,
      tokens: 100,
    }, admin), 'client ai usage write');

    await assertAllowed(firestoreSet('aiBudgets/company-budget', {
      companyId,
      dailyLimitUsd: 25,
    }, admin), 'admin ai budget write');
    await assertDenied(firestoreSet('aiBudgets/viewer-budget', {
      companyId,
      dailyLimitUsd: 999,
    }, viewer), 'viewer ai budget write');
  });

  it('allows subscriptions only to permitted users or company members', async () => {
    await assertAllowed(firestoreGet('subscriptions/company-subscription', owner), 'owner company subscription read');
    await assertAllowed(firestoreGet('subscriptions/company-subscription', director), 'director company subscription read');
    await assertDenied(firestoreGet('subscriptions/company-subscription', outsider), 'outsider company subscription read');

    await assertAllowed(firestoreGet('subscriptions/outsider-subscription', outsider), 'ownerUid subscription owner read');
    await assertDenied(firestoreGet('subscriptions/outsider-subscription', director), 'unrelated user subscription read');

    await assertAllowed(firestoreSet('subscriptions/director-owned-subscription', {
      ownerUid: director.uid,
      status: 'active',
      plan: 'basic',
    }, director), 'user-owned subscription create');
    await assertAllowed(firestoreSet('subscriptions/director-company-subscription', {
      companyId,
      ownerUid: director.uid,
      status: 'active',
      plan: 'pro',
    }, director), 'company subscription create by director');
  });
});
