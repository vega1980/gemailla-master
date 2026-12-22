const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

function createStore(initial = {}) {
  const store = new Map();
  for (const [collection, docs] of Object.entries(initial)) {
    for (const [id, data] of Object.entries(docs)) {
      store.set(`${collection}/${id}`, structuredClone(data));
    }
  }
  return store;
}

class MockDocSnap {
  constructor(id, data) {
    this.id = id;
    this._data = data;
    this.exists = data !== undefined;
  }

  data() {
    return this._data;
  }
}

class MockQuerySnap {
  constructor(docs) {
    this.docs = docs;
    this.empty = docs.length === 0;
  }
}

function createFirestore(store) {
  function docRef(collectionName, id) {
    return {
      collectionName,
      id,
      key: `${collectionName}/${id}`,
      async get() {
        return new MockDocSnap(id, store.get(this.key));
      },
      async set(value, options = {}) {
        if (collectionName === 'aiAuditLogs') {
          const visit = (data) => {
            assert.notEqual(data, undefined, 'Firestore audit writes cannot contain undefined');
            if (data && typeof data === 'object') Object.values(data).forEach(visit);
          };
          visit(value);
        }
        const previous = options.merge ? (store.get(this.key) || {}) : {};
        store.set(this.key, { ...previous, ...structuredClone(value) });
      },
    };
  }

  function query(collectionName) {
    const filters = [];
    return {
      where(field, op, value) {
        assert.equal(op, '==');
        filters.push({ field, value });
        return this;
      },
      limit() {
        return this;
      },
      async get() {
        const docs = [];
        for (const [key, data] of store.entries()) {
          const [candidateCollection, id] = key.split('/');
          if (candidateCollection !== collectionName) continue;
          if (filters.every(({ field, value }) => data?.[field] === value)) {
            docs.push(new MockDocSnap(id, data));
          }
        }
        return new MockQuerySnap(docs);
      },
    };
  }

  return {
    collection(collectionName) {
      return {
        doc(id) {
          return docRef(collectionName, id);
        },
        where(field, op, value) {
          return query(collectionName).where(field, op, value);
        },
      };
    },
    async runTransaction(callback) {
      return callback({
        async get(ref) {
          return new MockDocSnap(ref.id, store.get(ref.key));
        },
        set(ref, value, options = {}) {
          const previous = options.merge ? (store.get(ref.key) || {}) : {};
          store.set(ref.key, { ...previous, ...structuredClone(value) });
        },
      });
    },
  };
}

function seedStore(overrides = {}) {
  return createStore({
    companies: {
      validCompany: { status: 'active', ownerUid: 'owner-uid' },
      memberCompany: { status: 'active', ownerUid: 'other-owner' },
    },
    companyMembers: {
      memberCompany_memberUid: { companyId: 'memberCompany', userUid: 'memberUid', status: 'active', role: 'admin' },
      memberCompany_guestUid: { companyId: 'memberCompany', userUid: 'guestUid', status: 'active', role: 'guest' },
    },
    companyEntitlements: {
      validCompany: { companyId: 'validCompany', plan: 'pro', status: 'active', aiAccess: true, currentPeriodEnd: '2999-01-01T00:00:00.000Z' },
      memberCompany: { companyId: 'memberCompany', plan: 'pro', status: 'active', aiAccess: true, currentPeriodEnd: '2999-01-01T00:00:00.000Z' },
    },
    documents: {
      validDoc: { companyId: 'validCompany', storagePath: 'companies/validCompany/documents/validDoc/doc.txt' },
      otherTenantDoc: { companyId: 'otherCompany', storagePath: 'companies/otherCompany/documents/otherDoc/doc.txt' },
    },
    aiRateLimits: overrides.aiRateLimits || {},
    aiUsage: overrides.aiUsage || {},
    runtimeConfig: overrides.runtimeConfig || {},
  });
}

function createReq({ token = 'valid-token', appCheckToken = 'valid-app-check', body = {}, method = 'POST' } = {}) {
  const headers = new Map();
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (appCheckToken) headers.set('x-firebase-appcheck', appCheckToken);
  headers.set('x-correlation-id', 'corr-ai-handler');
  return {
    method,
    body,
    get(name) {
      return headers.get(String(name).toLowerCase()) || '';
    },
  };
}

function createRes() {
  return {
    headers: {},
    statusCode: 200,
    payload: null,
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };
}

function createConfig(overrides = {}) {
  return {
    provider: 'vertex-gemini',
    model: 'gemini-3.6-flash',
    rateLimitWindowMs: 60000,
    rateLimitMaxRequests: 30,
    dailyTokenLimit: 50000,
    dailyBudgetUsd: 5,
    reservedOutputTokens: 1200,
    providers: {
      'vertex-gemini': {
        provider: 'vertex-gemini',
        model: 'gemini-3.6-flash',
        project: 'test-project',
        location: 'global',
        apiVersion: 'v1',
        timeoutMs: 3210,
        pricing: {
          models: {
            'gemini-3.6-flash': {
              // Fixture de pruebas; produccion debe obtener pricing aprobado
              // desde runtimeConfig/ai o entorno, no desde tests.
              inputPer1kTokensUsd: 0.1,
              cachedInputPer1kTokensUsd: 0.02,
              outputPer1kTokensUsd: 0.4,
              reasoningTokenTreatment: 'billable',
              reasoningPer1kTokensUsd: 0.3,
            },
          },
        },
      },
    },
    source: 'runtimeConfig/ai',
    ...overrides,
  };
}

function loadAiHandler({
  store = seedStore(),
  config = createConfig(),
  verifyIdToken = async (token) => {
    if (token !== 'valid-token') throw new Error('bad token');
    return { uid: 'owner-uid' };
  },
  verifyAppCheckToken = async (token) => {
    if (token !== 'valid-app-check') throw new Error('bad App Check token');
    return { appId: 'test-app' };
  },
  geminiImpl = async () => ({
    outputText: 'Gemini OK',
    provider: 'vertex-gemini',
    model: 'gemini-3.6-flash',
    usage: { input_tokens: 1000, output_tokens: 500, total_tokens: 1900, cached_input_tokens: 200, reasoning_tokens: 100, tool_use_prompt_tokens: 300 },
    usageAvailable: true,
    finishReason: 'STOP',
  }),
  buildDocumentContext = async (documents) => documents.length ? 'contexto validado' : '',
}) {
  delete process.env.OPENAI_API_KEY;
  const firestore = createFirestore(store);
  const firebaseAdmin = {
    getAdminAppCheck() {
      return { verifyToken: verifyAppCheckToken };
    },
    getAdminAuth() {
      return { verifyIdToken };
    },
    getAdminFirestore() {
      return firestore;
    },
  };

  const originalLoad = Module._load;
  const modulePath = require.resolve('../handlers/aiHandler');

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === '../firebaseAdmin') return firebaseAdmin;
    if (request === '../config') {
      return {
        DEFAULT_AI_REQUEST_TIMEOUT_MS: 45000,
        DEFAULT_VERTEX_API_VERSION: 'v1',
        DEFAULT_VERTEX_GEMINI_MODEL: 'gemini-3.6-flash',
        DEFAULT_VERTEX_GEMINI_PROVIDER: 'vertex-gemini',
        getAiRuntimeConfig: async () => config,
      };
    }
    if (request === './documentContextBuilder') {
      return { buildDocumentContext };
    }
    if (request === './geminiVertexAdapter') {
      return { callGeminiVertexAdapter: geminiImpl };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    delete require.cache[require.resolve('../policies/appCheckPolicy')];
    delete require.cache[modulePath];
    return require(modulePath);
  } finally {
    Module._load = originalLoad;
  }
}

function collectDocs(store, collectionName) {
  return Array.from(store.entries())
    .filter(([key]) => key.startsWith(`${collectionName}/`))
    .map(([, value]) => value);
}

test('aiHandler rejects missing, invalid and emulator App Check tokens in production before document access or model usage', async (t) => {
  const previous = { emulator: process.env.FUNCTIONS_EMULATOR, project: process.env.GCLOUD_PROJECT };
  delete process.env.FUNCTIONS_EMULATOR;
  process.env.GCLOUD_PROJECT = 'gemailla-production-test';
  t.after(() => {
    for (const [name, value] of Object.entries({ FUNCTIONS_EMULATOR: previous.emulator, GCLOUD_PROJECT: previous.project })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  for (const appCheckToken of [null, 'invalid-app-check', 'firebase-emulator-app-check']) {
    await t.test(String(appCheckToken), async () => {
      const store = seedStore();
      let documentReads = 0;
      let modelCalls = 0;
      const { aiHandler } = loadAiHandler({
        store,
        buildDocumentContext: async () => { documentReads += 1; return 'context'; },
        geminiImpl: async () => { modelCalls += 1; throw new Error('must not call model'); },
      });
      const res = createRes();
      await aiHandler(createReq({ appCheckToken, body: { companyId: 'validCompany', prompt: 'Hola', documentIds: ['validDoc'] } }), res);
      assert.equal(res.statusCode, 401);
      assert.match(res.payload.error, appCheckToken ? /App Check inválido/ : /App Check requerido/);
      assert.equal(documentReads, 0);
      assert.equal(modelCalls, 0);
      assert.equal(collectDocs(store, 'aiUsage').length, 0);
      assert.equal(collectDocs(store, 'aiRateLimits').length, 0);
    });
  }
});

test('aiHandler verifies the App Check token before reading authorized documents', async () => {
  const events = [];
  const { aiHandler } = loadAiHandler({
    verifyAppCheckToken: async (token) => {
      assert.equal(token, 'valid-app-check');
      events.push('app-check');
      return { appId: 'test-app' };
    },
    buildDocumentContext: async () => { events.push('documents'); return 'context'; },
  });
  const res = createRes();
  await aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola', documentIds: ['validDoc'] } }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(events, ['app-check', 'documents']);
});

test('aiHandler usa exclusivamente vertex-gemini y no consulta OPENAI_API_KEY', async () => {
  const store = seedStore();
  let geminiCalls = 0;
  const { aiHandler } = loadAiHandler({
    store,
    config: createConfig(),
    geminiImpl: async (params) => {
      geminiCalls += 1;
      assert.equal(params.providerConfiguration.project, 'test-project');
      assert.equal(params.providerConfiguration.location, 'global');
      assert.equal(params.providerConfiguration.apiVersion, 'v1');
      assert.equal(params.providerConfiguration.timeoutMs, 3210);
      assert.equal(process.env.OPENAI_API_KEY, undefined);
      return {
        outputText: 'Gemini interno',
        provider: 'vertex-gemini',
        model: 'gemini-3.6-flash',
        usage: {
          input_tokens: 1000,
          output_tokens: 500,
          total_tokens: 1900,
          cached_input_tokens: 200,
          reasoning_tokens: 100,
          tool_use_prompt_tokens: 300,
        },
        usageAvailable: true,
        finishReason: 'STOP',
      };
    },
  });

  const res = createRes();
  await aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola', integration: 'openai' } }), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.provider, 'vertex-gemini');
  assert.equal(res.payload.model, 'gemini-3.6-flash');
  assert.equal(res.payload.response, 'Gemini interno');
  assert.equal(res.payload.tokens, 1900);
  assert.equal(res.payload.costUsd, 0.344);
  assert.equal(geminiCalls, 1);

  const costLogs = collectDocs(store, 'aiCostLogs');
  assert.equal(costLogs.length, 1);
  assert.equal(costLogs[0].provider, 'vertex-gemini');
  assert.equal(costLogs[0].model, 'gemini-3.6-flash');
  assert.equal(costLogs[0].integration, 'gemailla-ai');
});

test('aiHandler normaliza integration=openai a gemailla-ai', async () => {
  const store = seedStore();
  const { aiHandler } = loadAiHandler({
    store,
    config: createConfig(),
  });

  const res = createRes();
  await aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola', integration: 'openai' } }), res);

  assert.equal(res.statusCode, 200);

  const costLogs = collectDocs(store, 'aiCostLogs');
  assert.equal(costLogs.length, 1);
  assert.equal(costLogs[0].integration, 'gemailla-ai');
});

test('aiHandler falla de forma controlada para proveedor desconocido y no hace fallback', async () => {
  const store = seedStore();
  let geminiCalls = 0;
  const { aiHandler } = loadAiHandler({
    store,
    config: createConfig({ provider: 'anthropic', model: 'claude-x' }),
    geminiImpl: async () => {
      geminiCalls += 1;
      return { outputText: 'x', provider: 'vertex-gemini', model: 'gemini-3.6-flash', usage: {}, usageAvailable: false };
    },
  });

  const res = createRes();
  await aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola' } }), res);

  assert.equal(res.statusCode, 501);
  assert.match(res.payload.error, /Proveedor LLM no soportado/);
  assert.equal(geminiCalls, 0);
  assert.equal(collectDocs(store, 'aiUsage').length, 0);
  assert.equal(collectDocs(store, 'aiRateLimits').length, 0);
});

test('aiHandler autentica y autoriza antes de Vertex, conserva aislamiento multiempresa y rechazo de documentos cruzados', async () => {
  let providerCalls = 0;
  const providerTracker = async () => {
    providerCalls += 1;
    return { outputText: 'x', provider: 'vertex-gemini', model: 'gemini-3.6-flash', usage: {}, usageAvailable: false };
  };

  const authFail = loadAiHandler({
    config: createConfig(),
    verifyIdToken: async () => {
      throw new Error('bad token');
    },
    geminiImpl: providerTracker,
  });
  const authRes = createRes();
  await authFail.aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola' } }), authRes);
  assert.equal(authRes.statusCode, 401);
  assert.equal(providerCalls, 0);

  const roleFail = loadAiHandler({
    config: createConfig(),
    verifyIdToken: async () => ({ uid: 'guestUid' }),
    geminiImpl: providerTracker,
  });
  const roleRes = createRes();
  await roleFail.aiHandler(createReq({ body: { companyId: 'memberCompany', prompt: 'Hola' } }), roleRes);
  assert.equal(roleRes.statusCode, 403);
  assert.equal(providerCalls, 0);

  const tenantFail = loadAiHandler({
    config: createConfig(),
    geminiImpl: providerTracker,
  });
  const tenantRes = createRes();
  await tenantFail.aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola', documentIds: ['otherTenantDoc'] } }), tenantRes);
  assert.equal(tenantRes.statusCode, 403);
  assert.match(tenantRes.payload.error, /no pertenece a la empresa validada/);
  assert.equal(providerCalls, 0);
});

test('aiHandler procesa JSON estructurado en aiHandler y rechaza JSON inválido o texto adicional', async () => {
  const schema = { type: 'object', properties: { total: { type: 'number' } } };

  const valid = loadAiHandler({
    config: createConfig(),
    geminiImpl: async () => ({
      outputText: '{"total":123.45}',
      provider: 'vertex-gemini',
      model: 'gemini-3.6-flash',
      usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15, cached_input_tokens: 0, reasoning_tokens: 0, tool_use_prompt_tokens: 0 },
      usageAvailable: true,
      finishReason: 'STOP',
    }),
  });
  const validRes = createRes();
  await valid.aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola', response_json_schema: schema } }), validRes);
  assert.equal(validRes.statusCode, 200);
  assert.equal(validRes.payload.total, 123.45);
  assert.deepEqual(validRes.payload.response, { total: 123.45 });

  const invalid = loadAiHandler({
    config: createConfig(),
    geminiImpl: async () => ({
      outputText: 'texto libre',
      provider: 'vertex-gemini',
      model: 'gemini-3.6-flash',
      usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15, cached_input_tokens: 0, reasoning_tokens: 0, tool_use_prompt_tokens: 0 },
      usageAvailable: true,
      finishReason: 'STOP',
    }),
  });
  const invalidRes = createRes();
  await invalid.aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola', response_json_schema: schema } }), invalidRes);
  assert.equal(invalidRes.statusCode, 502);
  assert.match(invalidRes.payload.error, /JSON válido/);

  const extraText = loadAiHandler({
    config: createConfig(),
    geminiImpl: async () => ({
      outputText: 'antes {"total":123.45} despues',
      provider: 'vertex-gemini',
      model: 'gemini-3.6-flash',
      usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15, cached_input_tokens: 0, reasoning_tokens: 0, tool_use_prompt_tokens: 0 },
      usageAvailable: true,
      finishReason: 'STOP',
    }),
  });
  const extraRes = createRes();
  await extraText.aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola', response_json_schema: schema } }), extraRes);
  assert.equal(extraRes.statusCode, 502);
  assert.match(extraRes.payload.error, /JSON válido/);
});

test('aiHandler conserva la reserva cuando falta usageMetadata de vertex-gemini y no inventa costos', async () => {
  const store = seedStore();
  const { aiHandler } = loadAiHandler({
    store,
    config: createConfig(),
    geminiImpl: async () => ({
      outputText: 'Gemini sin usage',
      provider: 'vertex-gemini',
      model: 'gemini-3.6-flash',
      usage: {},
      usageAvailable: false,
      finishReason: 'STOP',
    }),
  });

  const res = createRes();
  await aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola' } }), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.provider, 'vertex-gemini');
  assert.equal(res.payload.tokens, null);
  assert.equal(res.payload.costUsd, null);

  const usageDocs = collectDocs(store, 'aiUsage');
  assert.equal(usageDocs.length, 1);
  assert.equal(usageDocs[0].reservedTokens > 0, true);
  assert.equal(usageDocs[0].reservedBudgetUsd > 0, true);
  assert.equal(usageDocs[0].pendingUsageMetadataCount, 1);
  assert.equal(usageDocs[0].tokensUsed || 0, 0);
  assert.equal(collectDocs(store, 'aiCostLogs').length, 0);
});

test('aiHandler estima la reserva de Vertex Gemini con pricing propio del provider/model configurado', async () => {
  const store = seedStore();
  const { aiHandler } = loadAiHandler({
    store,
    config: createConfig(),
    geminiImpl: async () => ({
      outputText: 'Gemini con pricing propio',
      provider: 'vertex-gemini',
      model: 'gemini-3.6-flash',
      usage: {
        input_tokens: 10,
        output_tokens: 5,
        total_tokens: 15,
        cached_input_tokens: 0,
        reasoning_tokens: 0,
        tool_use_prompt_tokens: 0,
      },
      usageAvailable: true,
      finishReason: 'STOP',
    }),
  });

  const res = createRes();
  await aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola' } }), res);

  assert.equal(res.statusCode, 200);

  const usageDocs = collectDocs(store, 'aiUsage');
  assert.equal(usageDocs.length, 1);
  assert.equal(usageDocs[0].reservedBudgetUsd, 0);
  assert.equal(usageDocs[0].budgetUsedUsd, 0.003);
});

test('aiHandler falla antes de llamar a Vertex cuando falta pricing aprobado para el modelo', async () => {
  const store = seedStore();
  let geminiCalls = 0;
  const baseConfig = createConfig();
  const { aiHandler } = loadAiHandler({
    store,
    config: createConfig({
      providers: {
        ...baseConfig.providers,
        'vertex-gemini': {
          ...baseConfig.providers['vertex-gemini'],
          pricing: {},
        },
      },
    }),
    geminiImpl: async () => {
      geminiCalls += 1;
      return {
        outputText: 'no debe llamarse',
        provider: 'vertex-gemini',
        model: 'gemini-3.6-flash',
        usage: {},
        usageAvailable: false,
        finishReason: 'STOP',
      };
    },
  });

  const res = createRes();
  await aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola' } }), res);

  assert.equal(res.statusCode, 503);
  assert.match(res.payload.error, /Falta configuracion aprobada de precios para vertex-gemini\/gemini-3.6-flash/);
  assert.equal(geminiCalls, 0);
  assert.equal(collectDocs(store, 'aiUsage').length, 0);
});

test('aiHandler falla antes de llamar a Vertex cuando falta configuración obligatoria del modelo', async () => {
  let geminiCalls = 0;
  const baseConfig = createConfig();
  const { aiHandler } = loadAiHandler({
    config: createConfig({
      model: '',
      providers: {
        ...baseConfig.providers,
        'vertex-gemini': {
          ...baseConfig.providers['vertex-gemini'],
          model: '',
        },
      },
    }),
    geminiImpl: async () => {
      geminiCalls += 1;
      return {
        outputText: 'no debe llamarse',
        provider: 'vertex-gemini',
        model: 'gemini-3.6-flash',
        usage: {},
        usageAvailable: false,
        finishReason: 'STOP',
      };
    },
  });

  const res = createRes();
  await aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola' } }), res);

  assert.equal(res.statusCode, 503);
  assert.match(res.payload.error, /modelo exacto aprobado/);
  assert.equal(geminiCalls, 0);
});

test('aiHandler usa el modelo válido del proveedor cuando runtimeConfig.model está vacío', async () => {
  let geminiCalls = 0;
  const { aiHandler } = loadAiHandler({
    config: createConfig({ model: '' }),
    geminiImpl: async () => {
      geminiCalls += 1;
      return {
        outputText: 'Fallback válido',
        provider: 'vertex-gemini',
        model: 'gemini-3.6-flash',
        usage: {},
        usageAvailable: false,
        finishReason: 'STOP',
      };
    },
  });

  const res = createRes();
  await aiHandler(createReq({ body: { companyId: 'validCompany', prompt: 'Hola' } }), res);

  assert.equal(res.statusCode, 200);
  assert.equal(geminiCalls, 1);
});


test('anonymous IA rejection persists an audit event without optional reservation fields', async () => {
  const store = seedStore();
  const { aiHandler } = loadAiHandler({ store });
  const res = createRes();
  await aiHandler(createReq({ token: null, body: { prompt: 'verificación' } }), res);
  assert.equal(res.statusCode, 401);
  const events = collectDocs(store, 'aiAuditLogs');
  assert.ok(events.length > 0, 'rejection must be persisted, not only logged');
  for (const event of events) {
    assert.equal(Object.hasOwn(event, 'estimatedTokens'), false);
    assert.equal(Object.hasOwn(event, 'estimatedCostUsd'), false);
  }
});
