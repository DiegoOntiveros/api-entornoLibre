const express = require('express');
const bcrypt = require('bcryptjs');
const prisma = require('../lib/prisma');
const { EMAIL_REGEX } = require('../lib/constants');
const { requireAuth, signToken } = require('../middleware/auth');

const router = express.Router();

function formatUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
  };
}

router.post('/register', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (name.length < 2) {
      return res.status(400).json({ message: 'El nombre debe tener al menos 2 caracteres.' });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ message: 'Ingresa un correo válido.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: 'La contraseña debe tener al menos 8 caracteres.' });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ message: 'Ya existe una cuenta registrada con este correo.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { name, email, password: passwordHash },
    });

    const token = signToken(user);
    return res.status(201).json({ token, user: formatUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!EMAIL_REGEX.test(email) || !password) {
      return res.status(400).json({ message: 'Ingresa tu correo y contraseña.' });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json({ message: 'Correo o contraseña incorrectos.' });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ message: 'Correo o contraseña incorrectos.' });
    }

    const token = signToken(user);
    return res.status(200).json({ token, user: formatUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) {
      return res.status(401).json({ message: 'Usuario no encontrado.' });
    }
    return res.status(200).json({ user: formatUser(user) });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
