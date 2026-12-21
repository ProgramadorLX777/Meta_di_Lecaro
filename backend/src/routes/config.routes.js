import { Router } from 'express';
import { db } from '../config/firebase.js';
import { verificarAccesoSaaS, tieneAccesoAMarca } from '../middlewares/auth.js';

const router = Router();

// GET /api/config?anio=2026&mes=12
router.get('/', verificarAccesoSaaS, async (req, res) => {
  try {
    const { tenantId, uid } = req.user;
    const anio = Number(req.query.anio) || 2026;
    const mes = Number(req.query.mes) || 12;

    // 1. Marcas permitidas del usuario
    const marcasSnap = await db.collection('marcas')
      .where('tenantId', '==', tenantId)
      .where('activa', '==', true)
      .get();

    const marcasPermitidas = [];
    const idsPermitidos = new Set();
    marcasSnap.forEach((doc) => {
      if (tieneAccesoAMarca(req.user, doc.id)) {
        marcasPermitidas.push({ marcaId: doc.id, nombre: doc.data().nombre });
        idsPermitidos.add(doc.id);
      }
    });

    // 2. Metas actuales del mes
    const metasSnap = await db.collection('metas_mensuales')
      .where('tenantId', '==', tenantId)
      .where('usuarioId', '==', uid)
      .where('anio', '==', anio)
      .where('mes', '==', mes)
      .get();

    const metasMap = new Map();
    metasSnap.forEach((doc) => {
      const data = doc.data();
      if (idsPermitidos.has(data.marcaId)) {
        metasMap.set(data.marcaId, Number(data.montoObjetivo || 0));
      }
    });

    const metas = marcasPermitidas.map((m) => ({
      marcaId: m.marcaId,
      nombre: m.nombre,
      montoObjetivo: metasMap.get(m.marcaId) || 0
    }));

    // 3. Calendario laboral del mes
    const calDoc = await db.collection('calendario_laboral')
      .doc(`${tenantId}_${uid}_${anio}_${mes}`)
      .get();
    const diasLaborables = calDoc.exists ? calDoc.data().diasLaborables : [];

    res.json({ anio, mes, metas, diasLaborables });
  } catch (error) {
    console.error('ERROR EN GET /api/config:', error);
    res.status(500).json({ error: 'Error cargando configuración', detalle: error.message });
  }
});

// POST /api/config/metas
router.post('/metas', verificarAccesoSaaS, async (req, res) => {
  try {
    const { tenantId, uid } = req.user;
    const { anio, mes, metas } = req.body;

    if (!anio || !mes || !Array.isArray(metas)) {
      return res.status(400).json({ error: 'anio, mes y metas son obligatorios' });
    }

    // Validar permisos antes de escribir
    for (const item of metas) {
      if (!item.marcaId || !tieneAccesoAMarca(req.user, item.marcaId)) {
        return res.status(403).json({ error: `Sin permiso para editar la marca ${item.marcaId}` });
      }
      const marcaDoc = await db.collection('marcas').doc(item.marcaId).get();
      if (!marcaDoc.exists || marcaDoc.data().tenantId !== tenantId) {
        return res.status(403).json({ error: `Marca no válida para tu organización` });
      }
    }

    const batch = db.batch();
    const ahora = new Date().toISOString();

    for (const item of metas) {
      const docId = `${tenantId}_${uid}_${item.marcaId}_${Number(anio)}_${Number(mes)}`;
      const ref = db.collection('metas_mensuales').doc(docId);
      batch.set(ref, {
        tenantId,
        usuarioId: uid,
        marcaId: item.marcaId,
        anio: Number(anio),
        mes: Number(mes),
        montoObjetivo: Math.max(0, Number(item.montoObjetivo || 0)),
        updatedAt: ahora
      }, { merge: true });
    }

    await batch.commit();
    res.json({ mensaje: 'Metas actualizadas correctamente' });
  } catch (error) {
    console.error('ERROR EN POST /api/config/metas:', error);
    res.status(500).json({ error: 'Error guardando metas', detalle: error.message });
  }
});

// POST /api/config/calendario
router.post('/calendario', verificarAccesoSaaS, async (req, res) => {
  try {
    const { tenantId, uid } = req.user;
    const { anio, mes, diasLaborables } = req.body;

    if (!anio || !mes || !Array.isArray(diasLaborables)) {
      return res.status(400).json({ error: 'anio, mes y diasLaborables son obligatorios' });
    }

    const docId = `${tenantId}_${uid}_${Number(anio)}_${Number(mes)}`;
    await db.collection('calendario_laboral').doc(docId).set({
      tenantId,
      usuarioId: uid,
      anio: Number(anio),
      mes: Number(mes),
      diasLaborables: [...new Set(diasLaborables)].sort(),
      updatedAt: new Date().toISOString()
    }, { merge: true });

    res.json({ mensaje: 'Calendario laboral actualizado correctamente' });
  } catch (error) {
    console.error('ERROR EN POST /api/config/calendario:', error);
    res.status(500).json({ error: 'Error guardando calendario', detalle: error.message });
  }
});

export default router;