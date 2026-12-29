import { db } from '../config/firebase.js';

const TENANT_ID = 'tenant_loreal';
const ahora = new Date().toISOString();

const TIENDAS = [
  {
    id: 'tienda_falabella',
    nombre: 'Falabella',
    slug: 'falabella',
    // Incluye DF (Ralph Lauren, Armani, Valentino, Prada) + YSL + resto
    marcasDisponibles: [
      'marca_ralph_lauder',
      'marca_ralph_lauren',
      'marca_armani',
      'marca_valentino',
      'marca_prada',
      'marca_ysl',
      'marca_lancome',
      'marca_biotherm',
      'marca_estee_lauder'
    ]
  },
  {
    id: 'tienda_ripley',
    nombre: 'Ripley',
    slug: 'ripley',
    marcasDisponibles: [
      'marca_ralph_lauren',
      'marca_armani',
      'marca_valentino',
      'marca_prada',
      'marca_ysl',
      'marca_lancome',
      'marca_biotherm',
      'marca_estee_lauder'
    ]
  },
  {
    id: 'tienda_paris',
    nombre: 'Paris',
    slug: 'paris',
    // En Paris NO está marca_ysl dentro de este módulo (es módulo aparte)
    marcasDisponibles: [
      'marca_ralph_lauren',
      'marca_armani',
      'marca_valentino',
      'marca_prada',
      'marca_lancome',
      'marca_biotherm',
      'marca_estee_lauder'
    ]
  }
];

async function ejecutar() {
  for (const t of TIENDAS) {
    await db.collection('tiendas').doc(t.id).set({
      tenantId: TENANT_ID,
      nombre: t.nombre,
      slug: t.slug,
      marcasDisponibles: t.marcasDisponibles,
      activa: true,
      updatedAt: ahora
    }, { merge: true });
    console.log(`Tienda lista: ${t.nombre} (${t.id})`);
  }
  console.log('\nLas 3 tiendas fueron creadas correctamente.');
  process.exit(0);
}

ejecutar().catch((err) => {
  console.error('ERROR EN SEED TIENDAS:', err);
  process.exit(1);
});