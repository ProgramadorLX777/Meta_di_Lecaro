import { auth, db } from '../config/firebase.js';

const ANIO = 2026;
const MES = 12;
const TENANT_ID = 'tenant_loreal';

// Asegura que las 4 marcas existan en Firestore bajo tenant_loreal
const MARCAS_INFO = [
  { id: 'marca_estee_lauder', nombre: 'Estée Lauder', colorHex: '#14213D', meta: 18000000 },
  { id: 'marca_biotherm', nombre: 'Biotherm', colorHex: '#0077B6', meta: 10000000 },
  { id: 'marca_lancome', nombre: 'Lancôme', colorHex: '#B5179E', meta: 22000000 },
  { id: 'marca_ysl', nombre: 'Yves Saint Laurent', colorHex: '#1A1A1A', meta: 20000000 }
];

const CONSULTORES = [
  // Estée Lauder (2 consultores)
  {
    email: 'consultor1.esteelauder@test.com',
    password: 'Password123!',
    nombre: 'Consultor 1 Estée Lauder',
    marcaId: 'marca_estee_lauder',
    meta: 18000000
  },
  {
    email: 'consultor2.esteelauder@test.com',
    password: 'Password123!',
    nombre: 'Consultor 2 Estée Lauder',
    marcaId: 'marca_estee_lauder',
    meta: 18000000
  },
  // Biotherm (2 consultores)
  {
    email: 'consultor1.biotherm@test.com',
    password: 'Password123!',
    nombre: 'Consultor 1 Biotherm',
    marcaId: 'marca_biotherm',
    meta: 10000000
  },
  {
    email: 'consultor2.biotherm@test.com',
    password: 'Password123!',
    nombre: 'Consultor 2 Biotherm',
    marcaId: 'marca_biotherm',
    meta: 10000000
  },
  // Lancôme (4 consultores)
  {
    email: 'consultor1.lancome@test.com',
    password: 'Password123!',
    nombre: 'Consultor 1 Lancôme',
    marcaId: 'marca_lancome',
    meta: 22000000
  },
  {
    email: 'consultor2.lancome@test.com',
    password: 'Password123!',
    nombre: 'Consultor 2 Lancôme',
    marcaId: 'marca_lancome',
    meta: 22000000
  },
  {
    email: 'consultor3.lancome@test.com',
    password: 'Password123!',
    nombre: 'Consultor 3 Lancôme',
    marcaId: 'marca_lancome',
    meta: 22000000
  },
  {
    email: 'consultor4.lancome@test.com',
    password: 'Password123!',
    nombre: 'Consultor 4 Lancôme',
    marcaId: 'marca_lancome',
    meta: 22000000
  },
  // Yves Saint Laurent (2 consultores)
  {
    email: 'consultor1.ysl@test.com',
    password: 'Password123!',
    nombre: 'Consultor 1 YSL',
    marcaId: 'marca_ysl',
    meta: 20000000
  },
  {
    email: 'consultor2.ysl@test.com',
    password: 'Password123!',
    nombre: 'Consultor 2 YSL',
    marcaId: 'marca_ysl',
    meta: 20000000
  }
];

function generarDiasMes(anio, mes) {
  const dias = [];
  const totalDias = new Date(anio, mes, 0).getDate();
  const mm = String(mes).padStart(2, '0');
  for (let d = 1; d <= totalDias; d++) {
    dias.push(`${anio}-${mm}-${String(d).padStart(2, '0')}`);
  }
  return dias;
}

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

  // 1. Asegurar marcas en Firestore
  for (const m of MARCAS_INFO) {
    await db.collection('marcas').doc(m.id).set({
      tenantId: TENANT_ID,
      nombre: m.nombre,
      colorHex: m.colorHex,
      activa: true,
      updatedAt: ahora
    }, { merge: true });
  }

  // 2. Crear los 10 consultores
  for (const c of CONSULTORES) {
    const uid = await asegurarUsuarioAuth(c);

    await db.collection('usuarios').doc(uid).set({
      email: c.email,
      nombre: c.nombre,
      rol: 'vendedor',
      tenantId: TENANT_ID,
      marcasPermitidas: [c.marcaId],
      activo: true,
      updatedAt: ahora
    }, { merge: true });

    await db.collection('calendario_laboral')
      .doc(`${TENANT_ID}_${uid}_${ANIO}_${MES}`)
      .set({
        tenantId: TENANT_ID,
        usuarioId: uid,
        anio: ANIO,
        mes: MES,
        diasLaborables,
        updatedAt: ahora
      }, { merge: true });

    await db.collection('metas_mensuales')
      .doc(`${TENANT_ID}_${uid}_${c.marcaId}_${ANIO}_${MES}`)
      .set({
        tenantId: TENANT_ID,
        usuarioId: uid,
        marcaId: c.marcaId,
        anio: ANIO,
        mes: MES,
        montoObjetivo: c.meta,
        updatedAt: ahora
      }, { merge: true });

    console.log(`Listo: ${c.email} / ${c.password} -> [${c.marcaId}]`);
  }

  console.log('\nLos 10 consultores fueron creados correctamente.');
  process.exit(0);
}

ejecutar().catch((err) => {
  console.error('ERROR EN SEED CONSULTORES LOREAL:', err);
  process.exit(1);
});