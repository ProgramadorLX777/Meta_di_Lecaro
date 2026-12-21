import { Router } from 'express';
import { auth, db } from '../config/firebase.js';
import { verificarAccesoSaaS } from '../middlewares/auth.js';

const router = Router();

// Middleware interno: solo admin_tenant o superadmin
function soloAdminTenant(req, res, next) {
  const { rol } = req.user;
  console.log('INTENTO ADMIN -> email:', req.user?.email, '| rol:', rol, '| tenant:', req.user?.tenantId);
  if (rol !== 'admin_tenant' && rol !== 'superadmin') {
    return res.status(403).json({ error: 'Acceso denegado. Se requiere rol de administrador.' });
  }
  next();
}

// GET /api/admin/usuarios -> Lista los usuarios y marcas del tenant
router.get('/usuarios', verificarAccesoSaaS, soloAdminTenant, async (req, res) => {
  try {
    const { tenantId } = req.user;

    const [usuariosSnap, marcasSnap] = await Promise.all([
      db.collection('usuarios').where('tenantId', '==', tenantId).get(),
      db.collection('marcas').where('tenantId', '==', tenantId).where('activa', '==', true).get()
    ]);

    const marcas = [];
    marcasSnap.forEach((doc) => {
      marcas.push({ marcaId: doc.id, nombre: doc.data().nombre });
    });

    const usuarios = [];
    usuariosSnap.forEach((doc) => {
      const data = doc.data();
      usuarios.push({
        uid: doc.id,
        email: data.email,
        nombre: data.nombre,
        rol: data.rol,
        activo: data.activo !== false,
        marcasPermitidas: Array.isArray(data.marcasPermitidas) ? data.marcasPermitidas : []
      });
    });

    res.json({ usuarios, marcas });
  } catch (error) {
    console.error('ERROR EN GET /api/admin/usuarios:', error);
    res.status(500).json({ error: 'Error cargando usuarios', detalle: error.message });
  }
});

// POST /api/admin/usuarios -> Crea un nuevo consultor/usuario en Auth + Firestore
router.post('/usuarios', verificarAccesoSaaS, soloAdminTenant, async (req, res) => {
  try {
    const { tenantId } = req.user;
    const { email, password, nombre, rol = 'vendedor', marcasPermitidas = [] } = req.body;

    if (!email || !password || !nombre) {
      return res.status(400).json({ error: 'email, password y nombre son obligatorios' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });
    }

    // Validar que las marcas pertenezcan al mismo tenant
    if (rol !== 'admin_tenant') {
      for (const marcaId of marcasPermitidas) {
        if (marcaId === '*') continue;
        const mDoc = await db.collection('marcas').doc(marcaId).get();
        if (!mDoc.exists || mDoc.data().tenantId !== tenantId) {
          return res.status(403).json({ error: `Marca no válida para tu organización: ${marcaId}` });
        }
      }
    }

    const userRecord = await auth.createUser({
      email: email.trim(),
      password,
      displayName: nombre.trim()
    });

    const ahora = new Date().toISOString();
    const marcasFinales = rol === 'admin_tenant' ? ['*'] : marcasPermitidas;

    await db.collection('usuarios').doc(userRecord.uid).set({
      email: email.trim(),
      nombre: nombre.trim(),
      rol,
      tenantId,
      marcasPermitidas: marcasFinales,
      activo: true,
      createdAt: ahora,
      updatedAt: ahora
    });

    // Crear calendario base del mes actual (diciembre 2026) para que pueda entrar de inmediato
    const anio = 2026;
    const mes = 12;
    const totalDias = new Date(anio, mes, 0).getDate();
    const diasLaborables = Array.from({ length: totalDias }, (_, i) =>
      `${anio}-${String(mes).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`
    );

    await db.collection('calendario_laboral').doc(`${tenantId}_${userRecord.uid}_${anio}_${mes}`).set({
      tenantId,
      usuarioId: userRecord.uid,
      anio,
      mes,
      diasLaborables,
      updatedAt: ahora
    });

    res.status(201).json({ mensaje: 'Usuario creado correctamente', uid: userRecord.uid });
  } catch (error) {
    console.error('ERROR EN POST /api/admin/usuarios:', error);
    const msg = error.code === 'auth/email-already-exists'
      ? 'Ese correo ya está registrado.'
      : error.message;
    res.status(500).json({ error: msg });
  }
});

// PATCH /api/admin/usuarios/:uid -> Activar/desactivar o cambiar marcasPermitidas
router.patch('/usuarios/:uid', verificarAccesoSaaS, soloAdminTenant, async (req, res) => {
  try {
    const { tenantId } = req.user;
    const { uid } = req.params;
    const { activo, marcasPermitidas, rol } = req.body;

    if (uid === req.user.uid && activo === false) {
      return res.status(400).json({ error: 'No puedes desactivar tu propia cuenta de administrador.' });
    }

    const userRef = db.collection('usuarios').doc(uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists || userDoc.data().tenantId !== tenantId) {
      return res.status(404).json({ error: 'Usuario no encontrado en tu organización' });
    }

    const cambios = { updatedAt: new Date().toISOString() };
    if (typeof activo === 'boolean') {
      cambios.activo = activo;
      await auth.updateUser(uid, { disabled: !activo });
    }
    if (rol) {
      cambios.rol = rol;
    }
    if (Array.isArray(marcasPermitidas)) {
      for (const marcaId of marcasPermitidas) {
        if (marcaId === '*') continue;
        const mDoc = await db.collection('marcas').doc(marcaId).get();
        if (!mDoc.exists || mDoc.data().tenantId !== tenantId) {
          return res.status(403).json({ error: `Marca no válida para tu organización: ${marcaId}` });
        }
      }
      cambios.marcasPermitidas = marcasPermitidas;
    }

    await userRef.set(cambios, { merge: true });
    res.json({ mensaje: 'Usuario actualizado correctamente' });
  } catch (error) {
    console.error('ERROR EN PATCH /api/admin/usuarios:', error);
    res.status(500).json({ error: 'Error actualizando usuario', detalle: error.message });
  }
});

export default router;