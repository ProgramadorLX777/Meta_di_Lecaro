import { auth, db } from '../config/firebase.js';

const ANIO = 2026;
const MES = 12;
const TENANT_ID = 'tenant_loreal';

const MARCAS_DF = [
  { id: 'marca_ralph_lauren', meta: 15000000 },
  { id: 'marca_giorgio_armani', meta: 35000000 },
  { id: 'marca_valentino', meta: 24000000 },
  { id: 'marca_prada', meta: 8000000 }
];

const CONSULTORES_DF = [
  {
    email: 'consultor1.df@test.com',
    password: 'Password123!',
    nombre: 'Consultor 1 DF'
  },
  {
    email: 'consultor2.df@test.com',
    password: 'Password123!',
    nombre: 'Consultor 2 DF'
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
  const marcasPermitidas = MARCAS_DF.map((m) => m.id);

  for (const c of CONSULTORES_DF) {
    const uid = await asegurarUsuarioAuth(c);

    // 1. Usuario en Firestore (aislado a tenant_loreal + solo las 4 marcas DF)
    await db.collection('usuarios').doc(uid).set({
      email: c.email,
      nombre: c.nombre,
      rol: 'vendedor',
      tenantId: TENANT_ID,
      marcasPermitidas,
      activo: true,
      updatedAt: ahora
    }, { merge: true });

    // 2. Calendario laboral diciembre 2026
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

    // 3. Metas mensuales para las 4 marcas DF
    for (const m of MARCAS_DF) {
      await db.collection('metas_mensuales')
        .doc(`${TENANT_ID}_${uid}_${m.id}_${ANIO}_${MES}`)
        .set({
          tenantId: TENANT_ID,
          usuarioId: uid,
          marcaId: m.id,
          anio: ANIO,
          mes: MES,
          montoObjetivo: m.meta,
          updatedAt: ahora
        }, { merge: true });
    }

    console.log(`Listo: ${c.email} / ${c.password} -> ${marcasPermitidas.join(', ')}`);
  }

  console.log('\nConsultores DF creados correctamente.');
  process.exit(0);
}

ejecutar().catch((err) => {
  console.error('ERROR EN SEED CONSULTORES DF:', err);
  process.exit(1);
});