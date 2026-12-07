const fs = require('fs');
const path = require('path');
const EmbeddedPostgres = require('embedded-postgres').default;

const DATA_DIR = path.join(__dirname, '..', '.local-pg');
const PORT = 5433;
const DB_NAME = 'entornolibre';

async function startLocalDb() {
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: 'postgres',
    password: 'postgres',
    port: PORT,
    persistent: true,
  });

  const isInitialized = fs.existsSync(path.join(DATA_DIR, 'PG_VERSION'));
  if (!isInitialized) {
    console.log('[local-db] Inicializando cluster local de PostgreSQL...');
    await pg.initialise();
  }

  console.log(`[local-db] Arrancando PostgreSQL local en 127.0.0.1:${PORT}...`);
  await pg.start();

  try {
    await pg.createDatabase(DB_NAME);
    console.log(`[local-db] Base de datos "${DB_NAME}" creada.`);
  } catch (err) {
    // Si ya existía de una sesión anterior, seguimos sin problema.
    if (!String(err.message || err).toLowerCase().includes('already exists')) {
      throw err;
    }
  }

  console.log(`[local-db] Listo -> postgresql://postgres:postgres@127.0.0.1:${PORT}/${DB_NAME}?schema=public`);
  return pg;
}

if (require.main === module) {
  let pgInstance = null;

  startLocalDb()
    .then((pg) => {
      pgInstance = pg;
      console.log('[local-db] Presiona Ctrl+C para detener PostgreSQL local.');
    })
    .catch((err) => {
      console.error('[local-db] Error:', err);
      process.exit(1);
    });

  async function stop() {
    if (pgInstance) {
      console.log('\n[local-db] Deteniendo PostgreSQL local...');
      await pgInstance.stop();
    }
    process.exit(0);
  }

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

module.exports = { startLocalDb };
