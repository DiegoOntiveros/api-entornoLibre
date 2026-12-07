const express = require('express');
const cors = require('cors');
const prisma = require('./lib/prisma');
const authRoutes = require('./routes/auth');
const reportsRoutes = require('./routes/reports');

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (_req, res) => {
  res.json({
    name: 'EntornoLibre API',
    status: 'ok',
    endpoints: ['/health', '/auth/register', '/auth/login', '/auth/me', '/reports', '/reports/mine'],
  });
});

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('[health] Error conectando a la base de datos:', err.message);
    res.status(503).json({ status: 'error', database: 'disconnected', message: 'Sin conexión a la base de datos.' });
  }
});

app.use('/auth', authRoutes);
app.use('/reports', reportsRoutes);

app.use((_req, res) => {
  res.status(404).json({ message: 'Ruta no encontrada.' });
});

app.use((err, _req, res, _next) => {
  console.error('[error]', err);
  const status = err.statusCode || 500;
  const message = status >= 500 && process.env.NODE_ENV === 'production'
    ? 'Error interno del servidor.'
    : err.message || 'Ocurrió un error inesperado.';
  res.status(status).json({ message });
});

module.exports = app;
