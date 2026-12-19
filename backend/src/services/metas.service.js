const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function calcularAnaliticaMarca({ metaMensual, ventasMes, diasLaborables, fechaHoy }) {
  let vendidoHastaAyer = 0;
  let vendidoHoy = 0;

  // Mapa rápido fecha -> monto vendido
  const ventasPorFecha = new Map();
  ventasMes.forEach((v) => {
    const monto = Number(v.montoVendido || 0);
    ventasPorFecha.set(v.fecha, (ventasPorFecha.get(v.fecha) || 0) + monto);
    if (v.fecha < fechaHoy) vendidoHastaAyer += monto;
    if (v.fecha === fechaHoy) vendidoHoy += monto;
  });

  const vendidoTotalAcumulado = vendidoHastaAyer + vendidoHoy;

  // Días laborables
  const diasRestantesIncluyendoHoy = diasLaborables.filter((f) => f >= fechaHoy).length;
  const diasRestantesDesdeManana = diasLaborables.filter((f) => f > fechaHoy).length;
  const diasTranscurridos = diasLaborables.filter((f) => f <= fechaHoy).length;

  // 1. Cuota sugerida HOY (al abrir caja)
  const saldoAlIniciarHoy = Math.max(0, metaMensual - vendidoHastaAyer);
  const cuotaSugeridaHoy = diasRestantesIncluyendoHoy > 0
    ? Number((saldoAlIniciarHoy / diasRestantesIncluyendoHoy).toFixed(0))
    : saldoAlIniciarHoy;

  // 2. Cuota recalibrada MAÑANA (con lo vendido hoy)
  const saldoAlCerrarHoy = Math.max(0, metaMensual - vendidoTotalAcumulado);
  const cuotaRecalibradaManana = diasRestantesDesdeManana > 0
    ? Number((saldoAlCerrarHoy / diasRestantesDesdeManana).toFixed(0))
    : saldoAlCerrarHoy;

  // 3. Minería: Promedio y rendimiento por día de la semana
  const acumuladoDiaSemana = Array.from({ length: 7 }, (_, i) => ({
    dia: DIAS_SEMANA[i],
    total: 0,
    conteo: 0,
    promedio: 0
  }));

  ventasMes.forEach((v) => {
    const d = new Date(`${v.fecha}T12:00:00`).getDay();
    acumuladoDiaSemana[d].total += Number(v.montoVendido || 0);
    acumuladoDiaSemana[d].conteo += 1;
  });

  acumuladoDiaSemana.forEach((item) => {
    item.promedio = item.conteo > 0 ? Math.round(item.total / item.conteo) : 0;
  });

  // 4. Proyección de cierre mensual (Forecast)
  const promedioDiarioReal = diasTranscurridos > 0
    ? vendidoTotalAcumulado / diasTranscurridos
    : 0;
  const proyeccionCierre = Math.round(
    vendidoTotalAcumulado + promedioDiarioReal * diasRestantesDesdeManana
  );
  const porcentajeProyectado = metaMensual > 0
    ? Number(((proyeccionCierre / metaMensual) * 100).toFixed(1))
    : 0;

  // 5. Serie temporal para gráfico Curva Real vs Ideal
  const cuotaBaseLineal = diasLaborables.length > 0 ? metaMensual / diasLaborables.length : 0;
  let acumReal = 0;
  let acumIdeal = 0;

  const serieDiaria = diasLaborables.map((fecha) => {
    acumIdeal += cuotaBaseLineal;
    const ventaDia = ventasPorFecha.get(fecha) || 0;
    if (fecha <= fechaHoy) acumReal += ventaDia;

    return {
      fecha,
      idealAcumulado: Math.round(acumIdeal),
      realAcumulado: fecha <= fechaHoy ? Math.round(acumReal) : null
    };
  });

  return {
    metaMensual,
    vendidoHastaAyer,
    vendidoHoy,
    vendidoTotalAcumulado,
    cuotaSugeridaHoy,
    cuotaRecalibradaManana,
    diasRestantesIncluyendoHoy,
    proyeccionCierre,
    porcentajeProyectado,
    rendimientoPorDiaSemana: acumuladoDiaSemana.filter((_, idx) => idx !== 0), // Lun a Sáb
    serieDiaria
  };
}