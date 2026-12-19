import { auth, db } from '../config/firebase.js';

export const verificarAccesoSaaS = async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Token no proporcionado' });
    }

    const token = header.split(' ')[1];
    const decoded = await auth.verifyIdToken(token);

    const userDoc = await db.collection('usuarios').doc(decoded.uid).get();
    if (!userDoc.exists || !userDoc.data().activo) {
      return res.status(403).json({ error: 'Usuario inactivo o no registrado' });
    }

    const userData = userDoc.data();

    if (userData.rol !== 'superadmin') {
      const tenantDoc = await db.collection('tenants').doc(userData.tenantId).get();
      if (!tenantDoc.exists) {
        return res.status(403).json({ error: 'Organización no encontrada' });
      }
      const estado = tenantDoc.data().estadoSuscripcion;
      if ((estado === 'vencido' || estado === 'suspendido') && req.method !== 'GET') {
        return res.status(402).json({ error: 'Suscripción vencida. Modo solo lectura.' });
      }
    }

    req.user = { uid: decoded.uid, ...userData };
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Token inválido o expirado', detalle: error.message });
  }
};