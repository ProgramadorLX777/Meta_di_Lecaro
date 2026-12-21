import { Router } from 'express';
import { db } from '../config/firebase.js';
import { verificarAccesoSaaS, tieneAccesoAMarca } from '../middlewares/auth.js';

const router = Router();

async function validarMarcaDelTenant(user, marcaId) {
  if (!tieneAccesoAMarca(user, marcaId)) {
    return { ok: false, status: 403, error: `No tienes permiso sobre la marca ${marcaId}` };
  }
  const marcaDoc = await db.collection('marcas').doc(marcaId).get();
  if (!marcaDoc.exists || marcaDoc.data().tenantId !== user.tenantId) {
    return { ok: false, status: 403, error: `Marca no válida para tu organización` };
  }
  return { ok: true };
}

// POST /api/ventas (Guarda una marca individual)
router.post('/', verificarAccesoSaaS, async (req, res) => {
  try {
    const { tenantId, uid } = req.user;
    const { marcaId, fecha, montoVendido, observacion = '' } = req.body;

    if (!marcaId || !fecha || montoVendido === undefined) {
      return res.status(400).json({ error: 'marcaId, fecha y montoVendido son obligatorios' });
    }

    const validacion = await validarMarcaDelTenant(req.user, marcaId);
    if (!validacion.ok) {
      return res.status(validacion.status).json({ error: validacion.error });
    }

    const docId = `${tenantId}_${uid}_${marcaId}_${fecha}`;
    await db.collection('ventas_diarias').doc(docId).set({
      tenantId,
      usuarioId: uid,
      marcaId,
      fecha,
      montoVendido: Number(montoVendido),
      observacion,
      updatedAt: new Date().toISOString()
    }, { merge: true });

    res.json({ mensaje: 'Venta registrada', id: docId });
  } catch (error) {
    console.error('ERROR EN POST /api/ventas:', error);
    res.status(500).json({ error: 'Error guardando venta', detalle: error.message });
  }
});

// POST /api/ventas/lote (Guarda todas las marcas del día en una sola operación)
router.post('/lote', verificarAccesoSaaS, async (req, res) => {
  try {
    const { tenantId, uid } = req.user;
    const { fecha, ventas } = req.body;

    if (!fecha || !Array.isArray(ventas) || ventas.length === 0) {
      return res.status(400).json({ error: 'fecha y el arreglo ventas son obligatorios' });
    }

    // Validar permisos de TODAS las marcas antes de escribir nada
    for (const item of ventas) {
      if (!item.marcaId) {
        return res.status(400).json({ error: 'Cada venta debe incluir marcaId' });
      }
      const validacion = await validarMarcaDelTenant(req.user, item.marcaId);
      if (!validacion.ok) {
        return res.status(validacion.status).json({ error: validacion.error });
      }
    }

    const batch = db.batch();
    const ahora = new Date().toISOString();

    for (const item of ventas) {
      const docId = `${tenantId}_${uid}_${item.marcaId}_${fecha}`;
      const ref = db.collection('ventas_diarias').doc(docId);
      batch.set(ref, {
        tenantId,
        usuarioId: uid,
        marcaId: item.marcaId,
        fecha,
        montoVendido: Number(item.montoVendido || 0),
        updatedAt: ahora
      }, { merge: true });
    }

    await batch.commit();
    res.json({ mensaje: 'Ventas del día guardadas correctamente', totalMarcas: ventas.length });
  } catch (error) {
    console.error('ERROR EN POST /api/ventas/lote:', error);
    res.status(500).json({ error: 'Error guardando ventas del día', detalle: error.message });
  }
});

export default router;