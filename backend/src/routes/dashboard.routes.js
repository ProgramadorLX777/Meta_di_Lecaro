import { Router } from 'express';
import { db } from '../config/firebase.js';
import {
  verificarAccesoSaaS,
  tieneAccesoAMarca,
  tieneAccesoATienda // <-- AGREGADO
} from '../middlewares/auth.js';
import { calcularAnaliticaMarca } from '../services/metas.service.js';

const router = Router();

// GET /api/dashboard?fecha=2026-12-18&tiendaId=tienda_paris
router.get('/', verificarAccesoSaaS, async (req, res) => {
  try {
    const { tenantId, uid } = req.user;
    const fechaHoy = req.query.fecha || new Date().toISOString().split('T')[0];
    const [anioStr, mesStr] = fechaHoy.split('-');
    const anio = Number(anioStr);
    const mes = Number(mesStr);

    // Leer y validar tiendaId si viene en la consulta
    const tiendaId = req.query.tiendaId ? String(req.query.tiendaId).trim() : '';
    let marcasDeTienda = null; // null = modo retrocompatible si no se envía tiendaId

    if (tiendaId) {
      // <-- AGREGADO: Capa 3 — Bloquear si el usuario no tiene permiso para esta tienda
      if (!tieneAccesoATienda(req.user, tiendaId)) {
        return res.status(403).json({
          error: 'No tienes acceso a esta tienda. Cambia de tienda e inicia sesión nuevamente.'
        });
      }
      // <-- FIN AGREGADO

      const tiendaDoc = await db.collection('tiendas').doc(tiendaId).get();
      if (!tiendaDoc.exists || tiendaDoc.data().activa === false) {
        return res.status(404).json({ error: 'Tienda no encontrada' });
      }
      marcasDeTienda = new Set(tiendaDoc.data().marcasDisponibles || []);
    }

    // 1. Marcas activas del tenant + filtro estricto por marcasPermitidas Y tienda
    const marcasSnap = await db.collection('marcas')
      .where('tenantId', '==', tenantId)
      .where('activa', '==', true)
      .get();

    const marcasPermitidasDocs = [];
    const marcasPermitidasIds = new Set();

    marcasSnap.forEach((doc) => {
      const permitidaUsuario = tieneAccesoAMarca(req.user, doc.id);
      const permitidaTienda = marcasDeTienda ? marcasDeTienda.has(doc.id) : true;

      if (permitidaUsuario && permitidaTienda) {
        marcasPermitidasDocs.push({ id: doc.id, ...doc.data() });
        marcasPermitidasIds.add(doc.id);
      }
    });

    // 2. Metas del mes (solo de las marcas permitidas en esa tienda)
    const metasSnap = await db.collection('metas_mensuales')
      .where('tenantId', '==', tenantId)
      .where('usuarioId', '==', uid)
      .where('anio', '==', anio)
      .where('mes', '==', mes)
      .get();

    const metasMap = new Map();
    let metaMensualTotal = 0;
    metasSnap.forEach((doc) => {
      const data = doc.data();
      if (!marcasPermitidasIds.has(data.marcaId)) return;
      metasMap.set(data.marcaId, Number(data.montoObjetivo || 0));
      metaMensualTotal += Number(data.montoObjetivo || 0);
    });

    // 3. Calendario laboral del mes
    const calDoc = await db.collection('calendario_laboral')
      .doc(`${tenantId}_${uid}_${anio}_${mes}`)
      .get();
    const diasLaborables = calDoc.exists ? calDoc.data().diasLaborables : [];

    // 4. Ventas del mes (solo de las marcas permitidas en esa tienda)
    const inicioMes = `${anioStr}-${mesStr}-01`;
    const finMes = `${anioStr}-${mesStr}-31`;
    const ventasSnap = await db.collection('ventas_diarias')
      .where('tenantId', '==', tenantId)
      .where('usuarioId', '==', uid)
      .where('fecha', '>=', inicioMes)
      .where('fecha', '<=', finMes)
      .get();

    const ventasTodas = [];
    const ventasPorFechaTotal = new Map();
    ventasSnap.forEach((doc) => {
      const v = doc.data();
      if (!marcasPermitidasIds.has(v.marcaId)) return;
      ventasTodas.push(v);
      const monto = Number(v.montoVendido || 0);
      ventasPorFechaTotal.set(v.fecha, (ventasPorFechaTotal.get(v.fecha) || 0) + monto);
    });

    // 5. Analítica por marca permitida
    const resumenMarcas = [];
    let totalMetaHoy = 0;
    let totalVendidoHoy = 0;

    marcasPermitidasDocs.forEach((marca) => {
      const metaMensual = metasMap.get(marca.id) || 0;
      const ventasMarca = ventasTodas.filter((v) => v.marcaId === marca.id);

      const analitica = calcularAnaliticaMarca({
        metaMensual,
        ventasMes: ventasMarca,
        diasLaborables,
        fechaHoy
      });

      totalMetaHoy += analitica.cuotaSugeridaHoy;
      totalVendidoHoy += analitica.vendidoHoy;

      resumenMarcas.push({
        marcaId: marca.id,
        nombre: marca.nombre,
        colorHex: marca.colorHex,
        ...analitica
      });
    });

    // 👇 AQUÍ AFUERA, cuando resumenMarcas ya está completo 👇
    const ORDEN_MARCAS = [
      'ralph',      // 1. Ralph Lauren
      'armani',     // 2. Giorgio Armani
      'valentino',  // 3. Valentino
      'prada',      // 4. Prada
      'yves',       // 5. Yves Saint Laurent
      'ysl'         // (respaldo por si el nombre dice YSL)
    ];

    const obtenerPosicion = (nombre) => {
      const n = String(nombre || '').toLowerCase();
      const idx = ORDEN_MARCAS.findIndex((clave) => n.includes(clave));
      return idx === -1 ? 999 : idx; // las demás marcas quedan al final
    };

    resumenMarcas.sort((a, b) => obtenerPosicion(a.nombre) - obtenerPosicion(b.nombre));

    // 6. Historial del mes (calculado exclusivamente con las marcas permitidas)
    const diasHastaHoy = diasLaborables.filter((f) => f <= fechaHoy);
    const diasRestantes = diasLaborables.filter((f) => f >= fechaHoy).length;
    let acumuladoGlobal = 0;

    const historialMes = diasHastaHoy.map((fecha) => {
      const restantesEseDia = diasLaborables.filter((f) => f >= fecha).length;
      const saldoEseDia = Math.max(0, metaMensualTotal - acumuladoGlobal);
      const metaEseDia = restantesEseDia > 0 ? Math.round(saldoEseDia / restantesEseDia) : 0;
      const vendidoEseDia = Math.round(ventasPorFechaTotal.get(fecha) || 0);
      const cumplimiento = metaEseDia > 0
        ? Number(((vendidoEseDia / metaEseDia) * 100).toFixed(1))
        : 0;

      acumuladoGlobal += vendidoEseDia;

      return {
        dia: Number(fecha.slice(8)),
        fecha,
        meta: metaEseDia,
        vendido: vendidoEseDia,
        cumplimiento
      };
    });

    res.json({
      rol: req.user.rol,
      tiendaId: tiendaId || null,
      fechaHoy,
      diasRestantes,
      totalMetaHoy,
      totalVendidoHoy,
      marcas: resumenMarcas,
      historialMes
    });
  } catch (error) {
    console.error('ERROR EN DASHBOARD:', error);
    res.status(500).json({ error: 'Error calculando dashboard', detalle: error.message });
  }
});

export default router;