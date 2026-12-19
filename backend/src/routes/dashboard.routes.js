import { Router } from 'express';
import { db } from '../config/firebase.js';
import { verificarAccesoSaaS } from '../middlewares/auth.js';
import { calcularAnaliticaMarca } from '../services/metas.service.js';

const router = Router();

// GET /api/dashboard?fecha=2026-12-16
router.get('/', verificarAccesoSaaS, async (req, res) => {
  try {
    const { tenantId, uid } = req.user;
    const fechaHoy = req.query.fecha || new Date().toISOString().split('T')[0];
    const [anioStr, mesStr] = fechaHoy.split('-');
    const anio = Number(anioStr);
    const mes = Number(mesStr);

    // 1. Obtener marcas activas del tenant
    const marcasSnap = await db.collection('marcas')
      .where('tenantId', '==', tenantId)
      .where('activa', '==', true)
      .get();

    // 2. Obtener metas del mes para el usuario
    const metasSnap = await db.collection('metas_mensuales')
      .where('tenantId', '==', tenantId)
      .where('usuarioId', '==', uid)
      .where('anio', '==', anio)
      .where('mes', '==', mes)
      .get();

    const metasMap = new Map();
    metasSnap.forEach((doc) => metasMap.set(doc.data().marcaId, doc.data().montoObjetivo));

    // 3. Obtener calendario laboral del mes
    const calDoc = await db.collection('calendario_laboral')
      .doc(`${tenantId}_${uid}_${anio}_${mes}`)
      .get();
    const diasLaborables = calDoc.exists ? calDoc.data().diasLaborables : [];

    // 4. Obtener ventas del usuario y filtrar el mes en memoria (evita requerir índice compuesto)
    const ventasSnap = await db.collection('ventas_diarias')
      .where('tenantId', '==', tenantId)
      .where('usuarioId', '==', uid)
      .get();

    const prefijoMes = `${anioStr}-${mesStr}-`;
    const ventasTodas = [];
    ventasSnap.forEach((doc) => {
      const data = doc.data();
      if (data.fecha && data.fecha.startsWith(prefijoMes)) {
        ventasTodas.push(data);
      }
    });

    // 5. Calcular analítica por marca
    const resumenMarcas = [];
    marcasSnap.forEach((doc) => {
      const marca = { id: doc.id, ...doc.data() };
      const metaMensual = metasMap.get(marca.id) || 0;
      const ventasMarca = ventasTodas.filter((v) => v.marcaId === marca.id);

      const analitica = calcularAnaliticaMarca({
        metaMensual,
        ventasMes: ventasMarca,
        diasLaborables,
        fechaHoy
      });

      resumenMarcas.push({
        marcaId: marca.id,
        nombre: marca.nombre,
        colorHex: marca.colorHex,
        ...analitica
      });
    });

    res.json({ fechaHoy, marcas: resumenMarcas });
  } catch (error) {
    console.error('ERROR EN DASHBOARD:', error);
    res.status(500).json({ error: 'Error calculando dashboard', detalle: error.message });
  }
});

export default router;