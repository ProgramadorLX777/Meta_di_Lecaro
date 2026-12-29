import { auth, db } from '../config/firebase.js';

// <-- RESTAURADO: helper para validar acceso a una marca específica
export function tieneAccesoAMarca(user, marcaId) {
  if (!marcaId) return false;
  if (user.rol === 'admin_tenant' || user.rol === 'superadmin') return true;
  const permitidas = Array.isArray(user.marcasPermitidas) ? user.marcasPermitidas : [];
  return permitidas.includes('*') || permitidas.includes(marcaId);
}
// <-- FIN RESTAURADO

// Helper para validar acceso a una tienda específica (Falabella, Ripley, Paris)
export function tieneAccesoATienda(user, tiendaId) {
  if (!tiendaId) return true;
  if (user.rol === 'admin_tenant' || user.rol === 'superadmin') return true;
  const permitidas = Array.isArray(user.tiendasPermitidas) ? user.tiendasPermitidas : [];
  return permitidas.includes('*') || permitidas.includes(tiendaId);
}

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

    // Capa 2: marcasPermitidas
    const marcasPermitidas = Array.isArray(userData.marcasPermitidas)
      ? userData.marcasPermitidas
      : userData.rol === 'admin_tenant' || userData.rol === 'superadmin'
        ? ['*']
        : [];

    // <-- AGREGADO: Capa 3: tiendasPermitidas
    const tiendasPermitidas = Array.isArray(userData.tiendasPermitidas)
      ? userData.tiendasPermitidas
      : userData.rol === 'admin_tenant' || userData.rol === 'superadmin'
        ? ['*']
        : [];
    // <-- FIN AGREGADO

    req.user = {
      uid: decoded.uid,
      ...userData,
      marcasPermitidas,
      tiendasPermitidas // <-- AGREGADO
    };

    next();
  } catch (error) {
    return res.status(401).json({ error: 'Token inválido o expirado', detalle: error.message });
  }
};