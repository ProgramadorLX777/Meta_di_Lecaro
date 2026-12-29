import { Router } from 'express';
import { db } from '../config/firebase.js';

const router = Router();

// GET /api/tiendas -> Lista pública de tiendas activas (solo id, nombre y slug)
router.get('/', async (req, res) => {
  try {
    const snap = await db.collection('tiendas')
      .where('activa', '==', true)
      .get();

    const tiendas = [];
    snap.forEach((doc) => {
      const data = doc.data();
      tiendas.push({
        id: doc.id,
        nombre: data.nombre,
        slug: data.slug
      });
    });

    // Orden alfabético limpio: Falabella, Paris, Ripley
    tiendas.sort((a, b) => a.nombre.localeCompare(b.nombre));
    res.json({ tiendas });
  } catch (error) {
    console.error('ERROR EN GET /api/tiendas:', error);
    res.status(500).json({ error: 'Error cargando tiendas' });
  }
});

export default router;