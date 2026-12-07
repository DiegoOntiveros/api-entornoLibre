require('dotenv').config();
const app = require('./app');
const prisma = require('./lib/prisma');

const PORT = Number(process.env.PORT) || 3000;

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`EntornoLibre API escuchando en http://localhost:${PORT}`);
});

async function shutdown(signal) {
  console.log(`\nRecibida señal ${signal}, cerrando servidor...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
