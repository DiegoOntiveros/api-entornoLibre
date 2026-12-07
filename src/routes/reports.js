const express = require('express');
const prisma = require('../lib/prisma');
const { CATEGORIES, STATUSES } = require('../lib/constants');
const { requireAuth } = require('../middleware/auth');
const { uploadSingleImage } = require('../middleware/upload');
const { uploadImage } = require('../services/storage');

const router = express.Router();

const reportInclude = {
  user: {
    select: {
      id: true,
      name: true,
    },
  },
};

function serializeReport(report) {
  return {
    id: report.id,
    title: report.title,
    description: report.description,
    category: report.category,
    status: report.status,
    imageUrl: report.imageUrl,
    locationText: report.locationText,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
    userId: report.userId,
    ...(report.user ? { author: report.user } : {}),
  };
}

function parseReportId(rawId) {
  const id = Number(rawId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// GET /reports — listado general (soporta filtros opcionales ?category=&status=&search=)
router.get('/', async (req, res, next) => {
  try {
    const { category, status, search } = req.query;
    const where = {};

    if (category && CATEGORIES.includes(String(category))) {
      where.category = String(category);
    }
    if (status && STATUSES.includes(String(status))) {
      where.status = String(status);
    }
    if (search && String(search).trim()) {
      const term = String(search).trim();
      where.OR = [
        { title: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { locationText: { contains: term, mode: 'insensitive' } },
      ];
    }

    const reports = await prisma.report.findMany({
      where,
      include: reportInclude,
      orderBy: { createdAt: 'desc' },
    });

    return res.status(200).json(reports.map(serializeReport));
  } catch (err) {
    return next(err);
  }
});

// GET /reports/mine — reportes creados por el usuario autenticado (debe ir antes de /:id)
router.get('/mine', requireAuth, async (req, res, next) => {
  try {
    const reports = await prisma.report.findMany({
      where: { userId: req.user.id },
      include: reportInclude,
      orderBy: { createdAt: 'desc' },
    });

    return res.status(200).json(reports.map(serializeReport));
  } catch (err) {
    return next(err);
  }
});

// GET /reports/:id — detalle de un reporte
router.get('/:id', async (req, res, next) => {
  try {
    const id = parseReportId(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID de reporte inválido.' });
    }

    const report = await prisma.report.findUnique({
      where: { id },
      include: reportInclude,
    });

    if (!report) {
      return res.status(404).json({ message: 'Reporte no encontrado.' });
    }

    return res.status(200).json(serializeReport(report));
  } catch (err) {
    return next(err);
  }
});

// POST /reports — crear reporte (multipart/form-data)
router.post('/', requireAuth, uploadSingleImage, async (req, res, next) => {
  try {
    const title = String(req.body?.title || '').trim();
    const description = String(req.body?.description || '').trim();
    const category = String(req.body?.category || '').trim();
    const locationText = String(req.body?.locationText || '').trim();

    if (title.length < 5) {
      return res.status(400).json({ message: 'El título debe tener al menos 5 caracteres.' });
    }
    if (description.length < 10) {
      return res.status(400).json({ message: 'La descripción debe tener al menos 10 caracteres.' });
    }
    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({
        message: `Categoría inválida. Valores permitidos: ${CATEGORIES.join(', ')}.`,
      });
    }
    if (!locationText) {
      return res.status(400).json({ message: 'Indica la ubicación del problema.' });
    }

    const imageUrl = req.file ? await uploadImage(req.file) : null;

    const report = await prisma.report.create({
      data: {
        title,
        description,
        category,
        status: 'Pendiente',
        locationText,
        imageUrl,
        userId: req.user.id,
      },
      include: reportInclude,
    });

    return res.status(201).json(serializeReport(report));
  } catch (err) {
    return next(err);
  }
});

async function handleUpdateReport(req, res, next, isPartial) {
  try {
    const id = parseReportId(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID de reporte inválido.' });
    }

    const existing = await prisma.report.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: 'Reporte no encontrado.' });
    }
    if (existing.userId !== req.user.id) {
      return res.status(403).json({ message: 'Solo el autor puede editar este reporte.' });
    }

    const data = {};
    const body = req.body || {};

    if (!isPartial || body.title !== undefined) {
      const title = String(body.title || '').trim();
      if (title.length < 5) {
        return res.status(400).json({ message: 'El título debe tener al menos 5 caracteres.' });
      }
      data.title = title;
    }

    if (!isPartial || body.description !== undefined) {
      const description = String(body.description || '').trim();
      if (description.length < 10) {
        return res.status(400).json({ message: 'La descripción debe tener al menos 10 caracteres.' });
      }
      data.description = description;
    }

    if (!isPartial || body.category !== undefined) {
      const category = String(body.category || '').trim();
      if (!CATEGORIES.includes(category)) {
        return res.status(400).json({
          message: `Categoría inválida. Valores permitidos: ${CATEGORIES.join(', ')}.`,
        });
      }
      data.category = category;
    }

    if (!isPartial || body.locationText !== undefined) {
      const locationText = String(body.locationText || '').trim();
      if (!locationText) {
        return res.status(400).json({ message: 'Indica la ubicación del problema.' });
      }
      data.locationText = locationText;
    }

    if (body.status !== undefined && String(body.status).trim() !== '') {
      const status = String(body.status).trim();
      if (!STATUSES.includes(status)) {
        return res.status(400).json({
          message: `Estado inválido. Valores permitidos: ${STATUSES.join(', ')}.`,
        });
      }
      data.status = status;
    }

    if (req.file) {
      data.imageUrl = await uploadImage(req.file);
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ message: 'No se enviaron campos para actualizar.' });
    }

    const updated = await prisma.report.update({
      where: { id },
      data,
      include: reportInclude,
    });

    return res.status(200).json(serializeReport(updated));
  } catch (err) {
    return next(err);
  }
}

// PUT /reports/:id — actualización completa (usado por la app móvil)
router.put('/:id', requireAuth, uploadSingleImage, (req, res, next) =>
  handleUpdateReport(req, res, next, false)
);

// PATCH /reports/:id — actualización parcial (ej. solo status)
router.patch('/:id', requireAuth, uploadSingleImage, (req, res, next) =>
  handleUpdateReport(req, res, next, true)
);

// DELETE /reports/:id — eliminar reporte (solo autor)
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = parseReportId(req.params.id);
    if (!id) {
      return res.status(400).json({ message: 'ID de reporte inválido.' });
    }

    const existing = await prisma.report.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: 'Reporte no encontrado.' });
    }
    if (existing.userId !== req.user.id) {
      return res.status(403).json({ message: 'Solo el autor puede eliminar este reporte.' });
    }

    await prisma.report.delete({ where: { id } });
    return res.status(200).json({ message: 'Reporte eliminado correctamente.' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
