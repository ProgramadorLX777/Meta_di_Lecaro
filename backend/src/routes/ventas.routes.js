import { Router } from 'express';
import { db } from '../config/firebase.js';
import { verificarAccesoSaaS } from '../middlewares/auth.js';

const router = Router();

// POST /api/ventas (Registra o actualiza la venta de un día para una marca)
router.post('/', verificarAccesoSaaS, async (req, res) => {
  try {
    const { tenantId, uid } = req.user;
    const { marcaId, fecha, montoVendido, observacion = '' } = req.body;

    if (!marcaId || !fecha || montoVendido === undefined) {
      return res.status(400).json({ error: 'marcaId, fecha y montoVendido son obligatorios' });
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

    res.json({ mensaje: 'Venta registrada y cuota recalibrada', id: docId });
  } catch (error) {
    res.status(500).json({ error: 'Error guardando venta', detalle: error.message });
  }
});

export default router;