import { auth, db } from '../config/firebase.js';

const ANIO = 2026;
const MES = 12;

// Genera todos los días de diciembre 2026 (2026-12-01 ... 2026-12-31)
function generarDiasMes(anio, mes) {
  const dias = [];
  const totalDias = new Date(anio, mes, 0).getDate();
  const mm = String(mes).padStart(2, '0');
  for (let d = 1; d <= totalDias; d++) {
    dias.push(`${anio}-${mm}-${String(d).padStart(2, '0')}`);
  }
  return dias;
}

const CONFIG = [
  {
    tenantId: 'tenant_loreal',
    tenantNombre: "L'Oréal Luxe",
    usuario: {
      email: 'loreal@test.com',
      password: 'Password123!',
      nombre: "Admin L'Oréal",
      rol: 'admin_tenant',
      marcasPermitidas: ['*']
    },
    marcas: [
      { id: 'marca_ralph_lauren', nombre: 'Ralph Lauren', colorHex: '#1D3557', meta: 15000000 },
      { id: 'marca_giorgio_armani', nombre: 'Giorgio Armani', colorHex: '#2B2D42', meta: 35000000 },
      { id: 'marca_prada', nombre: 'Prada', colorHex: '#4A4E69', meta: 8000000 },
      { id: 'marca_valentino', nombre: 'Valentino', colorHex: '#8D0801', meta: 24000000 },
      { id: 'marca_biotherm', nombre: 'Biotherm', colorHex: '#0077B6', meta: 10000000 },
      { id: 'marca_estee_lauder', nombre: 'Estée Lauder', colorHex: '#14213D', meta: 18000000 },
      { id: 'marca_lancome', nombre: 'Lancôme', colorHex: '#B5179E', meta: 22000000 }
    ]
  },
  {
    tenantId: 'tenant_chanel',
    tenantNombre: 'Chanel',
    usuario: {
      email: 'chanel@test.com',
      password: 'Password123!',
      nombre: 'Admin Chanel',
      rol: 'admin_marca',
      marcasPermitidas: ['marca_chanel']
    },
    marcas: [
      { id: 'marca_chanel', nombre: 'Chanel', colorHex: '#111111', meta: 40000000 }
    ]
  },
  {
    tenantId: 'tenant_dior',
    tenantNombre: 'Dior',
    usuario: {
      email: 'dior@test.com',
      password: 'Password123!',
      nombre: 'Admin Dior',
      rol: 'admin_marca',
      marcasPermitidas: ['marca_dior']
    },
    marcas: [
      { id: 'marca_dior', nombre: 'Dior', colorHex: '#6F1D34', meta: 38000000 }
    ]
  }
];

async function asegurarUsuarioAuth({ email, password, nombre }) {
  try {
    const existente = await auth.getUserByEmail(email);
    await auth.updateUser(existente.uid, { password, displayName: nombre });
    return existente.uid;
  } catch (err) {
    if (err.code === 'auth/user-not-found') {
      const nuevo = await auth.createUser({ email, password, displayName: nombre });
      return nuevo.uid;
    }
    throw err;
  }
}

async function ejecutar() {
  const diasLaborables = generarDiasMes(ANIO, MES);
  const ahora = new Date().toISOString();

  for (const cfg of CONFIG) {
    console.log(`\nProcesando ${cfg.tenantNombre} (${cfg.tenantId})...`);

    // 1. Tenant
    await db.collection('tenants').doc(cfg.tenantId).set({
      nombre: cfg.tenantNombre,
      estadoSuscripcion: 'activo',
      plan: 'enterprise',
      updatedAt: ahora
    }, { merge: true });

    // 2. Usuario en Firebase Auth + Firestore
    const uid = await asegurarUsuarioAuth(cfg.usuario);
    await db.collection('usuarios').doc(uid).set({
      email: cfg.usuario.email,
      nombre: cfg.usuario.nombre,
      rol: cfg.usuario.rol,
      tenantId: cfg.tenantId,
      marcasPermitidas: cfg.usuario.marcasPermitidas,
      activo: true,
      updatedAt: ahora
    }, { merge: true });

    // 3. Calendario laboral diciembre 2026
    await db.collection('calendario_laboral')
      .doc(`${cfg.tenantId}_${uid}_${ANIO}_${MES}`)
      .set({
        tenantId: cfg.tenantId,
        usuarioId: uid,
        anio: ANIO,
        mes: MES,
        diasLaborables,
        updatedAt: ahora
      }, { merge: true });

    // 4. Marcas y Metas mensuales
    for (const m of cfg.marcas) {
      await db.collection('marcas').doc(m.id).set({
        tenantId: cfg.tenantId,
        nombre: m.nombre,
        colorHex: m.colorHex,
        activa: true,
        updatedAt: ahora
      }, { merge: true });

      await db.collection('metas_mensuales')
        .doc(`${cfg.tenantId}_${uid}_${m.id}_${ANIO}_${MES}`)
        .set({
          tenantId: cfg.tenantId,
          usuarioId: uid,
          marcaId: m.id,
          anio: ANIO,
          mes: MES,
          montoObjetivo: m.meta,
          updatedAt: ahora
        }, { merge: true });
    }

    console.log(`Listo: ${cfg.usuario.email} / ${cfg.usuario.password} (${cfg.marcas.length} marca(s))`);
  }

  console.log('\nSeed completado sin errores.');
  process.exit(0);
}

ejecutar().catch((err) => {
  console.error('ERROR EN SEED:', err);
  process.exit(1);
});