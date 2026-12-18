#!/usr/bin/env node
/**
 * Prueba todos los endpoints de la colección Bruno "Yogurt Pro API".
 *
 * Uso:
 *   pnpm probar:backend
 *
 * Lee la configuración de `.env.local` (o variables de entorno):
 *   BACKEND_API_URL, BACKEND_EMAIL, BACKEND_PASSWORD
 *
 * Crea registros de prueba con un sufijo único y los borra al terminar.
 */

const baseUrl = (process.env.BACKEND_API_URL || 'https://backend-yogourt-sincronization-production.up.railway.app').replace(/\/+$/, '');
const email = process.env.BACKEND_EMAIL;
const password = process.env.BACKEND_PASSWORD;

if (!email || !password) {
  console.error('Faltan BACKEND_EMAIL y BACKEND_PASSWORD. Defínelos en .env.local o en el entorno.');
  process.exit(2);
}

const suffix = Date.now().toString(36);
const testPassword = 'clave12345';
let passed = 0;
let failed = 0;
const failures = [];

async function call(method, path, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(baseUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function expectStatus(res, ...codes) {
  expect(codes.includes(res.status), `estado ${res.status} (se esperaba ${codes.join('/')}): ${JSON.stringify(res.data).slice(0, 200)}`);
}

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  OK    ${name}`);
  } catch (error) {
    failed += 1;
    failures.push(`${name}: ${error.message}`);
    console.log(`  FALLA ${name}: ${error.message}`);
  }
}

async function safeDelete(path, token) {
  try {
    await call('DELETE', path, { token });
  } catch {
    // limpieza best-effort
  }
}

async function crudResource(label, resource, createBody, updateBody = { notes: 'Actualizado por prueba automática' }) {
  let id = '';
  try {
    await check(`${label}: listar`, async () => {
      const res = await call('GET', `/api/v1/${resource}?limit=5`, { token: masterToken });
      expectStatus(res, 200);
      expect(Array.isArray(res.data?.items), 'no devolvió items');
    });
    await check(`${label}: crear`, async () => {
      const res = await call('POST', `/api/v1/${resource}`, { token: masterToken, body: createBody });
      expectStatus(res, 200, 201);
      id = res.data?.id ?? res.data?.data?.id ?? '';
      expect(id, 'no devolvió id');
    });
    await check(`${label}: ver`, async () => {
      const res = await call('GET', `/api/v1/${resource}/${id}`, { token: masterToken });
      expectStatus(res, 200);
      expect(res.data?.id === id || res.data?.item?.id === id || res.data?.data?.id === id, 'no devolvió el registro');
    });
    await check(`${label}: actualizar`, async () => {
      const res = await call('PATCH', `/api/v1/${resource}/${id}`, { token: masterToken, body: updateBody });
      expectStatus(res, 200);
    });
    await check(`${label}: borrar`, async () => {
      const res = await call('DELETE', `/api/v1/${resource}/${id}`, { token: masterToken });
      expectStatus(res, 200, 204);
      id = '';
    });
  } finally {
    if (id) await safeDelete(`/api/v1/${resource}/${id}`, masterToken);
  }
}

console.log(`Backend: ${baseUrl}\n`);

/* ---------- 00 - Autenticación ---------- */
console.log('00 - Autenticación');

await check('GET /health', async () => {
  const res = await call('GET', '/health');
  expectStatus(res, 200);
  expect(res.data?.ok === true, 'ok no es true');
});

let masterToken = '';
let expiresAt = '';

await check('POST /api/v1/auth/login (maestro)', async () => {
  const res = await call('POST', '/api/v1/auth/login', { body: { email, password } });
  expectStatus(res, 200);
  expect(typeof res.data?.token === 'string' && res.data.token.length > 0, 'sin token');
  expect(res.data?.user?.role === 'master', 'el rol no es master');
  masterToken = res.data.token;
  expiresAt = res.data.expires_at ?? '';
});

await check('GET /api/v1/auth/me', async () => {
  const res = await call('GET', '/api/v1/auth/me', { token: masterToken });
  expectStatus(res, 200);
  expect(res.data?.user?.email === email, 'correo distinto');
});

await check('PATCH /api/v1/auth/me', async () => {
  const me = await call('GET', '/api/v1/auth/me', { token: masterToken });
  const currentName = me.data?.user?.name ?? 'Maestro';
  const res = await call('PATCH', '/api/v1/auth/me', { token: masterToken, body: { name: currentName } });
  expectStatus(res, 200);
});

await check('POST /api/v1/auth/bootstrap', async () => {
  const res = await call('POST', '/api/v1/auth/bootstrap', {
    body: { email: `bootstrap-${suffix}@yogurt.local`, password: testPassword, name: 'Bootstrap prueba' },
  });
  // 201 si el backend aún no tenía usuarios; 409 si el maestro ya existe.
  expectStatus(res, 201, 409);
});

// Cliente registrado para probar registro, login cliente, mis pedidos y token cliente.
let clientUser = null;
let clientToken = '';
let clientCustomerId = '';

await check('POST /api/v1/auth/register (cliente)', async () => {
  const res = await call('POST', '/api/v1/auth/register', {
    body: {
      email: `cliente-${suffix}@yogurt.local`,
      password: testPassword,
      name: `Cliente prueba ${suffix}`,
      customer: {
        name: `Cliente registro ${suffix}`,
        phone: '555-0202',
        price_per_order: 3500,
        habitual_quantity: 2,
      },
    },
  });
  expectStatus(res, 201);
  expect(res.data?.user?.role === 'client', 'el rol no es client');
  expect(typeof res.data?.token === 'string', 'sin token');
  clientUser = res.data.user;
  clientToken = res.data.token;
  clientCustomerId = res.data.user?.customer_id ?? '';
});

await check('POST /api/v1/auth/login (cliente)', async () => {
  const res = await call('POST', '/api/v1/auth/login', {
    body: { email: `cliente-${suffix}@yogurt.local`, password: testPassword },
  });
  expectStatus(res, 200);
  expect(res.data?.user?.role === 'client', 'el rol no es client');
  clientToken = res.data.token;
  if (!clientCustomerId) clientCustomerId = res.data.user?.customer_id ?? '';
});

await check('GET /api/v1/orders (mis pedidos, token cliente)', async () => {
  const res = await call('GET', '/api/v1/orders?limit=10', { token: clientToken });
  expectStatus(res, 200);
  expect(Array.isArray(res.data?.items), 'no devolvió items');
});

/* ---------- 01 - Bootstrap y reportes ---------- */
console.log('\n01 - Bootstrap y reportes');

await check('GET /api/v1/bootstrap', async () => {
  const res = await call('GET', '/api/v1/bootstrap', { token: masterToken });
  expectStatus(res, 200);
  expect(res.data?.tables && typeof res.data.tables === 'object', 'sin tablas');
  expect(Array.isArray(res.data.tables.customers), 'sin customers');
});

await check('GET /api/v1/dashboard', async () => {
  const res = await call('GET', '/api/v1/dashboard', { token: masterToken });
  expectStatus(res, 200);
  expect(res.data?.summary && typeof res.data.summary === 'object', 'sin summary');
});

await check('GET /api/v1/availability (calculada)', async () => {
  const res = await call('GET', '/api/v1/availability?from=2026-12-17&days=3', { token: masterToken });
  expectStatus(res, 200);
  expect(Array.isArray(res.data?.days), 'sin days');
});

/* ---------- 02 - Clientes ---------- */
console.log('\n02 - Clientes');

await crudResource('Clientes', 'customers', {
  name: `Cliente prueba ${suffix}`,
  phone: '555-0101',
  price_per_order: 3500,
  is_wholesale: false,
  sends_sms: true,
  delivery_days: ['lunes', 'jueves'],
  habitual_quantity: 2,
  notas: 'Creado por prueba automática',
}, { notas: 'Actualizado por prueba automática' });

/* ---------- 03 - Proveedores de leche ---------- */
console.log('\n03 - Proveedores de leche');

await crudResource('Proveedores de leche', 'milk_suppliers', {
  name: `Proveedor leche ${suffix}`,
  phone: '555-0303',
  price_per_liter: 2,
  notes: 'Creado por prueba automática',
});

/* ---------- 04 - Proveedores de madre ---------- */
console.log('\n04 - Proveedores de madre');

await crudResource('Proveedores de madre', 'mother_suppliers', {
  name: `Proveedor madre ${suffix}`,
  phone: '555-0404',
  price_per_liter: 50,
  notes: 'Creado por prueba automática',
});

/* ---------- 05 - Pedidos ---------- */
console.log('\n05 - Pedidos');

let orderCustomerId = '';
let orderId = '';

await check('Pedidos: preparar cliente', async () => {
  const res = await call('POST', '/api/v1/customers', {
    token: masterToken,
    body: { name: `Cliente pedidos ${suffix}`, price_per_order: 3500, delivery_days: ['lunes'] },
  });
  expectStatus(res, 200, 201);
  orderCustomerId = res.data?.id ?? '';
  expect(orderCustomerId, 'sin id de cliente');
});

await check('Pedidos: listar', async () => {
  const res = await call('GET', '/api/v1/orders?limit=5', { token: masterToken });
  expectStatus(res, 200);
  expect(Array.isArray(res.data?.items), 'sin items');
});

await check('Pedidos: crear (precio calculado)', async () => {
  const res = await call('POST', '/api/v1/orders', {
    token: masterToken,
    body: { customer_id: orderCustomerId, quantity: 2, notes: 'Pedido de prueba automática' },
  });
  expectStatus(res, 200, 201);
  orderId = res.data?.id ?? '';
  expect(orderId, 'sin id');
  expect(Number(res.data?.total_price ?? 0) === 7000, `total inesperado: ${res.data?.total_price}`);
});

await check('Pedidos: ver', async () => {
  const res = await call('GET', `/api/v1/orders/${orderId}`, { token: masterToken });
  expectStatus(res, 200);
});

await check('Pedidos: actualizar (entregado)', async () => {
  const res = await call('PATCH', `/api/v1/orders/${orderId}`, { token: masterToken, body: { status: 'entregado' } });
  expectStatus(res, 200);
});

await check('Pedidos: borrar', async () => {
  const res = await call('DELETE', `/api/v1/orders/${orderId}`, { token: masterToken });
  expectStatus(res, 200, 204);
  orderId = '';
});

if (orderCustomerId) await safeDelete(`/api/v1/customers/${orderCustomerId}`, masterToken);

/* ---------- 06 a 09 - Producción, líneas y gastos ---------- */
console.log('\n06 - Producción');

let milkSupplierId = '';
let motherSupplierId = '';
let batchId = '';
let lineMilkId = '';
let lineMotherId = '';
let expenseId = '';
let fullBatchId = '';

try {
  await check('Producción: preparar proveedores', async () => {
    const milk = await call('POST', '/api/v1/milk_suppliers', {
      token: masterToken,
      body: { name: `Leche producción ${suffix}`, price_per_liter: 2 },
    });
    expectStatus(milk, 200, 201);
    milkSupplierId = milk.data?.id ?? '';
    const mother = await call('POST', '/api/v1/mother_suppliers', {
      token: masterToken,
      body: { name: `Madre producción ${suffix}`, price_per_liter: 50 },
    });
    expectStatus(mother, 200, 201);
    motherSupplierId = mother.data?.id ?? '';
    expect(milkSupplierId && motherSupplierId, 'sin proveedores');
  });

  await check('Producción: crear lote', async () => {
    const res = await call('POST', '/api/v1/production_batches', {
      token: masterToken,
      body: {
        batch_date: '2026-12-09',
        milk_supplier_id: milkSupplierId,
        mother_supplier_id: motherSupplierId,
        milk_liters: 100,
        mother_liters: 2,
        milk_cost_per_liter: 2,
        mother_cost_per_liter: 50,
        notes: 'Lote de prueba automática',
      },
    });
    expectStatus(res, 200, 201);
    batchId = res.data?.id ?? '';
    expect(batchId, 'sin id');
  });

  await check('Producción: listar lotes', async () => {
    const res = await call('GET', '/api/v1/production_batches?limit=5', { token: masterToken });
    expectStatus(res, 200);
    expect(Array.isArray(res.data?.items), 'sin items');
  });

  await check('Producción: ver lote', async () => {
    const res = await call('GET', `/api/v1/production_batches/${batchId}`, { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Producción: actualizar lote', async () => {
    const res = await call('PATCH', `/api/v1/production_batches/${batchId}`, { token: masterToken, body: { milk_liters: 120 } });
    expectStatus(res, 200);
  });

  await check('Producción: crear lote completo', async () => {
    const res = await call('POST', '/api/v1/production_batches/full', {
      token: masterToken,
      body: {
        batch: {
          batch_date: '2026-12-09',
          milk_supplier_id: milkSupplierId,
          mother_supplier_id: motherSupplierId,
          milk_liters: 100,
          mother_liters: 2,
          milk_cost_per_liter: 2,
          mother_cost_per_liter: 50,
          notes: 'Lote completo de prueba automática',
        },
        milk_lines: [{ supplier_id: milkSupplierId, milk_liters: 100, cost_per_liter: 2 }],
        mother_lines: [{ supplier_id: motherSupplierId, mother_liters: 2, cost_per_liter: 50 }],
        expenses: [{ concept: 'Gas', quantity: 1, unit: 'unidad', unit_price: 10, total_price: 10 }],
      },
    });
    expectStatus(res, 200, 201);
    fullBatchId = res.data?.batch?.id ?? res.data?.id ?? '';
    expect(fullBatchId, 'sin id de lote');
  });

  await check('Producción: ver lote completo', async () => {
    const res = await call('GET', `/api/v1/production_batches/${fullBatchId}/full`, { token: masterToken });
    expectStatus(res, 200);
    expect(res.data?.batch?.id === fullBatchId || res.data?.id === fullBatchId, 'lote distinto');
  });

  console.log('\n07 - Líneas de leche');

  await check('Líneas de leche: listar', async () => {
    const res = await call('GET', '/api/v1/production_milk_lines?limit=5', { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Líneas de leche: crear', async () => {
    const res = await call('POST', '/api/v1/production_milk_lines', {
      token: masterToken,
      body: { batch_id: batchId, supplier_id: milkSupplierId, milk_liters: 100, cost_per_liter: 2 },
    });
    expectStatus(res, 200, 201);
    lineMilkId = res.data?.id ?? '';
    expect(lineMilkId, 'sin id');
  });

  await check('Líneas de leche: ver', async () => {
    const res = await call('GET', `/api/v1/production_milk_lines/${lineMilkId}`, { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Líneas de leche: actualizar', async () => {
    const res = await call('PATCH', `/api/v1/production_milk_lines/${lineMilkId}`, { token: masterToken, body: { cost_per_liter: 2.1 } });
    expectStatus(res, 200);
  });

  await check('Líneas de leche: borrar', async () => {
    const res = await call('DELETE', `/api/v1/production_milk_lines/${lineMilkId}`, { token: masterToken });
    expectStatus(res, 200, 204);
    lineMilkId = '';
  });

  console.log('\n08 - Líneas de madre');

  await check('Líneas de madre: listar', async () => {
    const res = await call('GET', '/api/v1/production_mother_lines?limit=5', { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Líneas de madre: crear', async () => {
    const res = await call('POST', '/api/v1/production_mother_lines', {
      token: masterToken,
      body: { batch_id: batchId, supplier_id: motherSupplierId, mother_liters: 2, cost_per_liter: 50 },
    });
    expectStatus(res, 200, 201);
    lineMotherId = res.data?.id ?? '';
    expect(lineMotherId, 'sin id');
  });

  await check('Líneas de madre: ver', async () => {
    const res = await call('GET', `/api/v1/production_mother_lines/${lineMotherId}`, { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Líneas de madre: actualizar', async () => {
    const res = await call('PATCH', `/api/v1/production_mother_lines/${lineMotherId}`, { token: masterToken, body: { cost_per_liter: 52 } });
    expectStatus(res, 200);
  });

  await check('Líneas de madre: borrar', async () => {
    const res = await call('DELETE', `/api/v1/production_mother_lines/${lineMotherId}`, { token: masterToken });
    expectStatus(res, 200, 204);
    lineMotherId = '';
  });

  console.log('\n09 - Gastos');

  await check('Gastos: listar', async () => {
    const res = await call('GET', '/api/v1/expenses?limit=5', { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Gastos: crear', async () => {
    const res = await call('POST', '/api/v1/expenses', {
      token: masterToken,
      body: {
        batch_id: batchId,
        expense_date: '2026-12-09',
        concept: 'Gas de prueba',
        provider: 'Proveedor de prueba',
        quantity: 1,
        unit: 'unidad',
        unit_price: 10,
        total_price: 10,
        notes: 'Gasto de prueba automática',
      },
    });
    expectStatus(res, 200, 201);
    expenseId = res.data?.id ?? '';
    expect(expenseId, 'sin id');
  });

  await check('Gastos: ver', async () => {
    const res = await call('GET', `/api/v1/expenses/${expenseId}`, { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Gastos: actualizar', async () => {
    const res = await call('PATCH', `/api/v1/expenses/${expenseId}`, { token: masterToken, body: { total_price: 12 } });
    expectStatus(res, 200);
  });

  await check('Gastos: borrar', async () => {
    const res = await call('DELETE', `/api/v1/expenses/${expenseId}`, { token: masterToken });
    expectStatus(res, 200, 204);
    expenseId = '';
  });

  console.log('\n13 - Anulación de lote');

  await check('Anular lote en cascada (DELETE /production_batches/:id)', async () => {
    const res = await call('DELETE', `/api/v1/production_batches/${batchId}`, { token: masterToken });
    expectStatus(res, 200, 204);
    batchId = '';
  });

  await check('Ver lote anulado (GET /production_batches/:id/full)', async () => {
    const res = await call('GET', `/api/v1/production_batches/${fullBatchId}/full`, { token: masterToken });
    // El lote anulado deja de estar disponible: 404 o lote con deleted_at.
    expect([200, 404].includes(res.status), `estado inesperado ${res.status}`);
  });
} finally {
  if (lineMilkId) await safeDelete(`/api/v1/production_milk_lines/${lineMilkId}`, masterToken);
  if (lineMotherId) await safeDelete(`/api/v1/production_mother_lines/${lineMotherId}`, masterToken);
  if (expenseId) await safeDelete(`/api/v1/expenses/${expenseId}`, masterToken);
  if (batchId) await safeDelete(`/api/v1/production_batches/${batchId}`, masterToken);
  if (fullBatchId) await safeDelete(`/api/v1/production_batches/${fullBatchId}`, masterToken);
  if (milkSupplierId) await safeDelete(`/api/v1/milk_suppliers/${milkSupplierId}`, masterToken);
  if (motherSupplierId) await safeDelete(`/api/v1/mother_suppliers/${motherSupplierId}`, masterToken);
}

/* ---------- 10 - Configuración ---------- */
console.log('\n10 - Configuración');

const settingId = `prueba_setting_${suffix}`;

await check('Configuración: listar ajustes', async () => {
  const res = await call('GET', '/api/v1/app_settings?limit=100', { token: masterToken });
  expectStatus(res, 200);
  expect(Array.isArray(res.data?.items), 'sin items');
});

await check('Configuración: crear ajuste de prueba', async () => {
  const res = await call('POST', '/api/v1/app_settings', { token: masterToken, body: { id: settingId, value: '4000' } });
  expectStatus(res, 200, 201);
});

await check('Configuración: ver ajuste', async () => {
  const res = await call('GET', `/api/v1/app_settings/${settingId}`, { token: masterToken });
  expectStatus(res, 200);
});

await check('Configuración: actualizar ajuste', async () => {
  const res = await call('PATCH', `/api/v1/app_settings/${settingId}`, { token: masterToken, body: { value: '4200' } });
  expectStatus(res, 200);
});

await check('Configuración: borrar ajuste de prueba', async () => {
  const res = await call('DELETE', `/api/v1/app_settings/${settingId}`, { token: masterToken });
  expectStatus(res, 200, 204);
});

/* ---------- 11 - Disponibilidad ---------- */
console.log('\n11 - Disponibilidad');

const availabilityDate = '2030-06-15';
let availabilityId = '';

try {
  await check('Disponibilidad: listar días', async () => {
    const res = await call('GET', '/api/v1/availability_days?limit=100', { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Disponibilidad: crear o guardar día', async () => {
    const res = await call('POST', '/api/v1/availability_days', {
      token: masterToken,
      body: { date: availabilityDate, enabled: true, capacity: 10 },
    });
    expectStatus(res, 200, 201);
    availabilityId = res.data?.id ?? '';
    expect(availabilityId, 'sin id');
  });

  await check('Disponibilidad: ver día', async () => {
    const res = await call('GET', `/api/v1/availability_days/${availabilityId}`, { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Disponibilidad: actualizar día', async () => {
    const res = await call('PATCH', `/api/v1/availability_days/${availabilityId}`, { token: masterToken, body: { capacity: 12 } });
    expectStatus(res, 200);
  });

  await check('Disponibilidad: borrar día', async () => {
    const res = await call('DELETE', `/api/v1/availability_days/${availabilityId}`, { token: masterToken });
    expectStatus(res, 200, 204);
    availabilityId = '';
  });

  await check('Disponibilidad: cupos calculados', async () => {
    const res = await call('GET', '/api/v1/availability?from=2026-12-15&days=3', { token: masterToken });
    expectStatus(res, 200);
    expect(Array.isArray(res.data?.days), 'sin days');
  });
} finally {
  if (availabilityId) await safeDelete(`/api/v1/availability_days/${availabilityId}`, masterToken);
}

/* ---------- 12 - Usuarios ---------- */
console.log('\n12 - Usuarios');

let replicaUserId = '';

try {
  await check('Usuarios: listar', async () => {
    const res = await call('GET', '/api/v1/users', { token: masterToken });
    expectStatus(res, 200);
    expect(Array.isArray(res.data?.users), 'sin users');
  });

  await check('Usuarios: crear réplica', async () => {
    const res = await call('POST', '/api/v1/users', {
      token: masterToken,
      body: { email: `replica-${suffix}@yogurt.local`, password: testPassword, name: 'Secundario prueba', role: 'replica' },
    });
    expectStatus(res, 200, 201);
    replicaUserId = res.data?.user?.id ?? res.data?.id ?? '';
    expect(replicaUserId, 'sin id');
  });

  await check('Usuarios: actualizar réplica', async () => {
    const res = await call('PATCH', `/api/v1/users/${replicaUserId}`, { token: masterToken, body: { name: 'Secundario actualizado' } });
    expectStatus(res, 200);
  });

  await check('Usuarios: desactivar réplica', async () => {
    const res = await call('DELETE', `/api/v1/users/${replicaUserId}`, { token: masterToken });
    expectStatus(res, 200, 204);
    replicaUserId = '';
  });
} finally {
  if (replicaUserId) await safeDelete(`/api/v1/users/${replicaUserId}`, masterToken);
}

/* ---------- 14 - Sincronización ---------- */
console.log('\n14 - Sincronización');

const syncRowId = `sync-prueba-${suffix}`;
const syncChange = {
  change_id: `prueba-${suffix}-001`,
  table_name: 'customers',
  row_id: syncRowId,
  operation: 'upsert',
  payload: JSON.stringify({
    id: syncRowId,
    name: `Cliente sync ${suffix}`,
    price_per_order: 3500,
    updated_at: new Date().toISOString(),
  }),
  origin_device_id: 'prueba-automatica',
  created_at: new Date().toISOString(),
};

try {
  await check('Sync: subir cambios', async () => {
    const res = await call('POST', '/api/v1/sync/changes', { token: masterToken, body: { changes: [syncChange] } });
    expectStatus(res, 200, 201);
  });

  await check('Sync: bajar cambios', async () => {
    const res = await call('GET', '/api/v1/sync/changes?since=0&limit=5', { token: masterToken });
    expectStatus(res, 200);
    expect(Array.isArray(res.data?.changes), 'sin changes');
  });

  await check('Sync: snapshot', async () => {
    const res = await call('GET', '/api/v1/sync/snapshot', { token: masterToken });
    expectStatus(res, 200);
    expect(Array.isArray(res.data?.changes), 'sin changes');
  });

  await check('Sync: estado', async () => {
    const res = await call('GET', '/api/v1/sync/state', { token: masterToken });
    expectStatus(res, 200);
    expect(typeof res.data?.cursor === 'number', 'sin cursor');
  });

  await check('Sync legacy: POST /changes', async () => {
    const res = await call('POST', '/changes', {
      token: masterToken,
      body: { changes: [{ ...syncChange, change_id: `prueba-${suffix}-legacy` }] },
    });
    expectStatus(res, 200, 201);
  });

  await check('Sync legacy: GET /changes', async () => {
    const res = await call('GET', '/changes?since=0&limit=5', { token: masterToken });
    expectStatus(res, 200);
  });

  await check('Sync legacy: GET /snapshot', async () => {
    const res = await call('GET', '/snapshot', { token: masterToken });
    expectStatus(res, 200);
  });
} finally {
  await safeDelete(`/api/v1/customers/${syncRowId}`, masterToken);
}

/* ---------- 15 - JSON legado ---------- */
console.log('\n15 - JSON legado');

const slaveDevice = `prueba-${suffix}`;

await check('JSON legado: obtener maestro (puede no existir)', async () => {
  const res = await call('GET', '/api/v1/json-master', { token: masterToken });
  expectStatus(res, 200, 404);
});

await check('JSON legado: guardar maestro', async () => {
  const res = await call('POST', '/api/v1/json-master', {
    token: masterToken,
    body: { app: 'Yogurt Pro', generatedAt: new Date().toISOString(), changes: [] },
  });
  expectStatus(res, 200, 201);
});

await check('JSON legado: obtener maestro', async () => {
  const res = await call('GET', '/api/v1/json-master', { token: masterToken });
  expectStatus(res, 200);
});

await check('JSON legado: listar esclavos', async () => {
  const res = await call('GET', '/api/v1/json-slave', { token: masterToken });
  expectStatus(res, 200);
});

await check('JSON legado: guardar esclavo', async () => {
  const res = await call('POST', `/api/v1/json-slave/${slaveDevice}`, {
    token: masterToken,
    body: { device: slaveDevice, generatedAt: new Date().toISOString() },
  });
  expectStatus(res, 200, 201);
});

await check('JSON legado: obtener esclavo', async () => {
  const res = await call('GET', `/api/v1/json-slave/${slaveDevice}`, { token: masterToken });
  expectStatus(res, 200);
});

await check('JSON legado: alias maestro', async () => {
  const res = await call('GET', '/json-master', { token: masterToken });
  expectStatus(res, 200);
});

await check('JSON legado: alias listar esclavos', async () => {
  const res = await call('GET', '/json-slave', { token: masterToken });
  expectStatus(res, 200);
});

await check('JSON legado: alias guardar esclavo', async () => {
  const res = await call('POST', `/json-slave/${slaveDevice}`, {
    token: masterToken,
    body: { device: slaveDevice, generatedAt: new Date().toISOString() },
  });
  expectStatus(res, 200, 201);
});

await check('JSON legado: alias obtener esclavo', async () => {
  const res = await call('GET', `/json-slave/${slaveDevice}`, { token: masterToken });
  expectStatus(res, 200);
});

/* ---------- 99 - Cierre de sesión ---------- */
console.log('\n99 - Cierre de sesión');

await check('POST /api/v1/auth/logout (token cliente)', async () => {
  if (!clientToken) {
    // Si el registro del cliente falló, se omite en vez de invalidar el token maestro.
    throw new Error('no hay token cliente para probar el cierre de sesión');
  }
  const res = await call('POST', '/api/v1/auth/logout', { token: clientToken });
  expectStatus(res, 200, 204);
});

await check('POST /api/v1/auth/logout (token maestro)', async () => {
  const res = await call('POST', '/api/v1/auth/logout', { token: masterToken });
  expectStatus(res, 200, 204);
});

// Limpieza del cliente registrado al principio (después de probar su logout).
if (clientUser?.id) await safeDelete(`/api/v1/users/${clientUser.id}`, masterToken);
if (clientCustomerId) await safeDelete(`/api/v1/customers/${clientCustomerId}`, masterToken);

/* ---------- Resumen ---------- */
console.log(`\nResultado: ${passed} correctas, ${failed} fallidas.`);
if (expiresAt) console.log(`Token maestro de prueba caducaba: ${expiresAt}`);
if (failed > 0) {
  console.log('\nFallos:');
  for (const failure of failures) console.log(`- ${failure}`);
  process.exit(1);
}
