require('dotenv').config();
const assert = require('assert');
const app = require('../src/app');
const prisma = require('../src/lib/prisma');

// PNG válido mínimo de 1x1 pixel para probar subida multipart de imagen
const SAMPLE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

async function request(baseUrl, path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, options);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, data: json };
}

async function runTests() {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const suffix = Date.now();
  const user1Email = `ana.${suffix}@entornolibre.test`;
  const user2Email = `luis.${suffix}@entornolibre.test`;

  let createdReportId = null;

  try {
    console.log(`Probando API en ${baseUrl}...\n`);

    // 1. Health check
    const health = await request(baseUrl, '/health');
    assert.strictEqual(health.status, 200, `Health falló: ${JSON.stringify(health)}`);
    assert.strictEqual(health.data.database, 'connected');
    console.log('✓ GET /health -> 200 (BD conectada)');

    // 2. Registro usuario 1
    const reg1 = await request(baseUrl, '/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ana Gómez', email: user1Email, password: 'password123' }),
    });
    assert.strictEqual(reg1.status, 201, `Registro 1 falló: ${JSON.stringify(reg1)}`);
    assert.ok(reg1.data.token && reg1.data.user.id);
    console.log('✓ POST /auth/register -> 201 (JWT + user)');

    // 3. Registro duplicado -> 409
    const dup = await request(baseUrl, '/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ana Duplicada', email: user1Email, password: 'password123' }),
    });
    assert.strictEqual(dup.status, 409);
    console.log('✓ POST /auth/register duplicado -> 409');

    // 4. Registro usuario 2 (para probar permisos de autor)
    const reg2 = await request(baseUrl, '/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Luis Pérez', email: user2Email, password: 'password123' }),
    });
    assert.strictEqual(reg2.status, 201);
    const token2 = reg2.data.token;

    // 5. Login correcto e incorrecto
    const badLogin = await request(baseUrl, '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user1Email, password: 'wrongpassword' }),
    });
    assert.strictEqual(badLogin.status, 401);

    const login1 = await request(baseUrl, '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user1Email, password: 'password123' }),
    });
    assert.strictEqual(login1.status, 200);
    const token1 = login1.data.token;
    console.log('✓ POST /auth/login -> 200 (y 401 con clave errónea)');

    // 6. GET /auth/me protegido
    const meNoAuth = await request(baseUrl, '/auth/me');
    assert.strictEqual(meNoAuth.status, 401);
    const meAuth = await request(baseUrl, '/auth/me', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.strictEqual(meAuth.status, 200);
    assert.strictEqual(meAuth.data.user.email, user1Email);
    console.log('✓ GET /auth/me -> 200 con JWT (y 401 sin token)');

    // 7. POST /reports sin token -> 401
    const unauthCreate = await request(baseUrl, '/reports', { method: 'POST' });
    assert.strictEqual(unauthCreate.status, 401);

    // 8. POST /reports con multipart/form-data e imagen
    const form = new FormData();
    form.append('title', 'Luminaria fundida frente al edificio B');
    form.append('description', 'La lámpara lleva tres noches apagada y la zona está muy oscura.');
    form.append('category', 'Luminarias');
    form.append('locationText', 'Explanada edificio B');
    form.append('image', new Blob([SAMPLE_PNG], { type: 'image/png' }), 'evidencia.png');

    const created = await request(baseUrl, '/reports', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` },
      body: form,
    });
    assert.strictEqual(created.status, 201, `Crear reporte falló: ${JSON.stringify(created)}`);
    assert.strictEqual(created.data.status, 'Pendiente');
    assert.strictEqual(created.data.userId, login1.data.user.id);
    assert.ok(created.data.imageUrl && created.data.imageUrl.startsWith('https://'));
    createdReportId = created.data.id;
    console.log(`✓ POST /reports (multipart + foto) -> 201 (id=${createdReportId})`);

    // 9. GET /reports (con y sin filtros)
    const listAll = await request(baseUrl, '/reports');
    assert.strictEqual(listAll.status, 200);
    assert.ok(Array.isArray(listAll.data) && listAll.data.some((r) => r.id === createdReportId));

    const listFiltered = await request(baseUrl, '/reports?category=Luminarias&status=Pendiente');
    assert.strictEqual(listFiltered.status, 200);
    assert.ok(listFiltered.data.some((r) => r.id === createdReportId));
    console.log('✓ GET /reports (feed + filtros) -> 200');

    // 10. GET /reports/mine
    const mine1 = await request(baseUrl, '/reports/mine', {
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.strictEqual(mine1.status, 200);
    assert.ok(mine1.data.some((r) => r.id === createdReportId));

    const mine2 = await request(baseUrl, '/reports/mine', {
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.strictEqual(mine2.status, 200);
    assert.ok(!mine2.data.some((r) => r.id === createdReportId));
    console.log('✓ GET /reports/mine -> 200 (solo reportes propios)');

    // 11. GET /reports/:id
    const detail = await request(baseUrl, `/reports/${createdReportId}`);
    assert.strictEqual(detail.status, 200);
    assert.strictEqual(detail.data.id, createdReportId);
    console.log('✓ GET /reports/:id -> 200');

    // 12. PUT /reports/:id por otro usuario -> 403
    const forbiddenEdit = await request(baseUrl, `/reports/${createdReportId}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token2}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Intento de edición ajena',
        description: 'No debería dejarme editar un reporte de otro usuario.',
        category: 'Baches',
        locationText: 'Calle 1',
        status: 'Resuelto',
      }),
    });
    assert.strictEqual(forbiddenEdit.status, 403);
    console.log('✓ PUT /reports/:id por otro usuario -> 403');

    // 13. PUT /reports/:id por autor (multipart, igual que la app móvil)
    const editForm = new FormData();
    editForm.append('title', 'Luminaria reparada parcialmente');
    editForm.append('description', 'Ya vino mantenimiento pero falta cambiar el foco superior.');
    editForm.append('category', 'Luminarias');
    editForm.append('locationText', 'Explanada edificio B, poste 3');
    editForm.append('status', 'En proceso');

    const edited = await request(baseUrl, `/reports/${createdReportId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token1}` },
      body: editForm,
    });
    assert.strictEqual(edited.status, 200, `Editar reporte falló: ${JSON.stringify(edited)}`);
    assert.strictEqual(edited.data.status, 'En proceso');
    console.log('✓ PUT /reports/:id por autor -> 200');

    // 14. PATCH /reports/:id (cambio parcial de estatus)
    const patched = await request(baseUrl, `/reports/${createdReportId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token1}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'Resuelto' }),
    });
    assert.strictEqual(patched.status, 200);
    assert.strictEqual(patched.data.status, 'Resuelto');
    console.log('✓ PATCH /reports/:id (estatus) -> 200');

    // 15. DELETE /reports/:id por otro usuario -> 403 y luego por autor -> 200
    const forbiddenDel = await request(baseUrl, `/reports/${createdReportId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token2}` },
    });
    assert.strictEqual(forbiddenDel.status, 403);

    const deleted = await request(baseUrl, `/reports/${createdReportId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token1}` },
    });
    assert.strictEqual(deleted.status, 200);
    createdReportId = null;

    const afterDelete = await request(baseUrl, `/reports/${edited.data.id}`);
    assert.strictEqual(afterDelete.status, 404);
    console.log('✓ DELETE /reports/:id -> 403 ajeno / 200 autor / 404 tras borrar');

    console.log('\n🎉 Todas las pruebas de la API pasaron correctamente.');
  } finally {
    // Limpiar usuarios de prueba
    await prisma.user.deleteMany({
      where: { email: { in: [user1Email, user2Email] } },
    }).catch(() => {});
    await prisma.$disconnect();
    server.close();
  }
}

runTests().catch((err) => {
  console.error('\n❌ Falló la suite de pruebas:', err);
  process.exit(1);
});
