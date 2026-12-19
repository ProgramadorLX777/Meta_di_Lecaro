import { db } from './src/config/firebase.js';

async function cargarDatosIniciales() {
  const uidUsuario = 'RC0jtq3TNIQOJFK7MQmbIr1ylbQ2'; // <--- REEMPLAZA CON TU UID REAL
  const tenantId = 'tenant_demo_01';

  console.log('Iniciando carga de datos en Firestore...');

  // 1. Crear la empresa (Tenant)
  await db.collection('tenants').doc(tenantId).set({
    nombreEmpresa: 'Perfumerías Demo Chile',
    plan: 'pro',
    estadoSuscripcion: 'activo',
    fechaVencimiento: '2027-01-31'
  });

  // 2. Vincular tu usuario de Authentication con el Tenant
  await db.collection('usuarios').doc(uidUsuario).set({
    tenantId,
    nombre: 'Jorge Admin',
    email: 'jorge@test.com',
    rol: 'admin_marca',
    activo: true
  });

  // 3. Crear 3 marcas de ejemplo
  const marcas = [
    { id: 'marca_ch', nombre: 'Carolina Herrera', colorHex: '#E11D48', meta: 3000000 },
    { id: 'marca_pr', nombre: 'Paco Rabanne', colorHex: '#D97706', meta: 2500000 },
    { id: 'marca_dior', nombre: 'Dior', colorHex: '#1D4ED8', meta: 4000000 }
  ];

  for (const m of marcas) {
    await db.collection('marcas').doc(m.id).set({
      tenantId,
      nombre: m.nombre,
      colorHex: m.colorHex,
      activa: true
    });

    const metaDocId = `${tenantId}_${uidUsuario}_${m.id}_2026_12`;
    await db.collection('metas_mensuales').doc(metaDocId).set({
      tenantId,
      usuarioId: uidUsuario,
      marcaId: m.id,
      anio: 2026,
      mes: 12,
      montoObjetivo: m.meta
    });
  }

  // 4. Definir días laborables de Diciembre 2026 (lunes a sábado)
  const diasLaborables = [];
  for (let dia = 1; dia <= 31; dia++) {
    const fechaStr = `2026-12-${String(dia).padStart(2, '0')}`;
    const fechaObj = new Date(`${fechaStr}T12:00:00`);
    if (fechaObj.getDay() !== 0) {
      diasLaborables.push(fechaStr);
    }
  }

  await db.collection('calendario_laboral').doc(`${tenantId}_${uidUsuario}_2026_12`).set({
    tenantId,
    usuarioId: uidUsuario,
    diasLaborables
  });

  console.log('¡Listo! Datos cargados correctamente en Firestore.');
  process.exit(0);
}

cargarDatosIniciales().catch((err) => {
  console.error('Error cargando datos:', err);
  process.exit(1);
});