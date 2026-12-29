import { Router } from 'express';
import { auth, db } from '../config/firebase.js';
import { verificarAccesoSaaS } from '../middlewares/auth.js';

const router = Router();

// Solo admin_tenant y superadmin pueden gestionar usuarios
function soloAdminTenant(req, res, next) {
  const rol = String(req.user?.rol || '').toLowerCase().trim();
  if (rol !== 'admin_tenant' && rol !== 'superadmin') {
    return res.status(403).json({ error: 'Acceso denegado. Se requiere rol de administrador.' });
  }
  next();
}

// GET /api/admin/usuarios -> Lista usuarios, marcas y tiendas del tenant
router.get('/usuarios', verificarAccesoSaaS, soloAdminTenant, async (req, res) => {
  try {
    const { tenantId } = req.user;

    const [usuariosSnap, marcasSnap, tiendasSnap] = await Promise.all([
      db.collection('usuarios').where('tenantId', '==', tenantId).get(),
      db.collection('marcas').where('tenantId', '==', tenantId).where('activa', '==', true).get(),
      // <-- AGREGADO: Traer tiendas activas del tenant para el Panel Admin
      db.collection('tiendas').where('tenantId', '==', tenantId).where('activa', '==', true).get()
      // <-- FIN AGREGADO
    ]);

    const usuarios = [];
    usuariosSnap.forEach((doc) => {
      usuarios.push({ uid: doc.id, ...doc.data() });
    });

    const marcas = [];
    marcasSnap.forEach((doc) => {
      marcas.push({ marcaId: doc.id, nombre: doc.data().nombre, colorHex: doc.data().colorHex });
    });

    // <-- AGREGADO: Mapear tiendas
    const tiendas = [];
    tiendasSnap.forEach((doc) => {
      tiendas.push({ id: doc.id, nombre: doc.data().nombre, slug: doc.data().slug });
    });
    tiendas.sort((a, b) => a.nombre.localeCompare(b.nombre));
    // <-- FIN AGREGADO

    res.json({ usuarios, marcas, tiendas });
  } catch (error) {
    console.error('ERROR EN GET /api/admin/usuarios:', error);
    res.status(500).json({ error: 'Error listando usuarios', detalle: error.message });
  }
});

// POST /api/admin/usuarios -> Crear nuevo usuario en Auth + Firestore
router.post('/usuarios', verificarAccesoSaaS, soloAdminTenant, async (req, res) => {
  try {
    const { tenantId } = req.user;
    const {
      email,
      password,
      nombre,
      rol = 'vendedor',
      marcasPermitidas = [],
      tiendasPermitidas = [] // <-- AGREGADO
    } = req.body;

    if (!email || !password || !nombre) {
      return res.status(400).json({ error: 'Nombre, correo y contraseña son obligatorios.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    }

    // Validar que las marcas pertenezcan al tenant
    const marcasFinales = rol === 'admin_tenant' ? ['*'] : marcasPermitidas;
    if (rol !== 'admin_tenant' && Array.isArray(marcasFinales)) {
      for (const marcaId of marcasFinales) {
        if (marcaId === '*') continue;
        const mDoc = await db.collection('marcas').doc(marcaId).get();
        if (!mDoc.exists || mDoc.data().tenantId !== tenantId) {
          return res.status(403).json({ error: `Marca no válida para tu organización: ${marcaId}` });
        }
      }
    }

    // <-- AGREGADO: Validar que las tiendas pertenezcan al tenant
    const tiendasFinales = rol === 'admin_tenant' ? ['*'] : tiendasPermitidas;
    if (rol !== 'admin_tenant' && Array.isArray(tiendasFinales)) {
      for (const tiendaId of tiendasFinales) {
        if (tiendaId === '*') continue;
        const tDoc = await db.collection('tiendas').doc(tiendaId).get();
        if (!tDoc.exists || tDoc.data().tenantId !== tenantId) {
          return res.status(403).json({ error: `Tienda no válida para tu organización: ${tiendaId}` });
        }
      }
    }
    // <-- FIN AGREGADO

    const userRecord = await auth.createUser({
      email: email.trim(),
      password,
      displayName: nombre.trim(),
      disabled: false
    });

    const ahora = new Date().toISOString();
    await db.collection('usuarios').doc(userRecord.uid).set({
      email: email.trim(),
      nombre: nombre.trim(),
      rol,
      tenantId,
      marcasPermitidas: marcasFinales,
      tiendasPermitidas: tiendasFinales, // <-- AGREGADO
      activo: true,
      createdAt: ahora,
      updatedAt: ahora
    });

    res.status(201).json({
      mensaje: 'Usuario creado correctamente',
      uid: userRecord.uid
    });
  } catch (error) {
    console.error('ERROR EN POST /api/admin/usuarios:', error);
    if (error.code === 'auth/email-already-exists') {
      return res.status(409).json({ error: 'Ya existe un usuario con ese correo.' });
    }
    res.status(500).json({ error: 'Error creando usuario', detalle: error.message });
  }
});

// PATCH /api/admin/usuarios/:uid -> Activar/desactivar o cambiar marcas/tiendas permitidas
router.patch('/usuarios/:uid', verificarAccesoSaaS, soloAdminTenant, async (req, res) => {
  try {
    const { tenantId } = req.user;
    const { uid } = req.params;
    const { activo, marcasPermitidas, tiendasPermitidas, rol } = req.body; // <-- AGREGADO tiendasPermitidas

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

    // <-- AGREGADO: Permitir actualizar tiendasPermitidas
    if (Array.isArray(tiendasPermitidas)) {
      for (const tiendaId of tiendasPermitidas) {
        if (tiendaId === '*') continue;
        const tDoc = await db.collection('tiendas').doc(tiendaId).get();
        if (!tDoc.exists || tDoc.data().tenantId !== tenantId) {
          return res.status(403).json({ error: `Tienda no válida para tu organización: ${tiendaId}` });
        }
      }
      cambios.tiendasPermitidas = tiendasPermitidas;
    }
    // <-- FIN AGREGADO

    await userRef.set(cambios, { merge: true });
    res.json({ mensaje: 'Usuario actualizado correctamente' });
  } catch (error) {
    console.error('ERROR EN PATCH /api/admin/usuarios:', error);
    res.status(500).json({ error: 'Error actualizando usuario', detalle: error.message });
  }
});

export default router;