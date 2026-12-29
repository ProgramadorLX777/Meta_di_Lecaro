import { ChangeDetectorRef, Component, ElementRef, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from './services/api.service';
import Chart from 'chart.js/auto';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class AppComponent {
  api = inject(ApiService);
  private cdr = inject(ChangeDetectorRef);

  // Selector de Tienda
  tiendas: { id: string; nombre: string; slug: string }[] = [];
  tiendaSeleccionada: { id: string; nombre: string; slug: string } | null = null;
  cargandoTiendas = false;

  // Login
  email = '';
  password = '';
  errorMsg = '';
  iniciandoSesion = false;
  intentosFallidos = 0;
  bloqueadoHasta = 0;

  // Estado
  usuarioLogueado = false;
  rolUsuario = '';
  fechaSeleccionada = '2026-12-18';
  diasRestantes = 0;
  totalMetaHoy = 0;
  totalVendidoHoy = 0;
  marcas: any[] = [];
  historialMes: any[] = [];
  mostrarHistorial = true;
  marcaSeleccionada: any = null;
  montosInput: Record<string, string> = {};
  cargando = false;
  guardando = false;
  mensajeOk = '';

  // Recuperar contraseña
  recuperandoPassword = false;

  // Modal Configuración
  mostrarConfig = false;
  cargandoConfig = false;
  guardandoConfig = false;
  configMetas: { marcaId: string; nombre: string; montoObjetivo: number }[] = [];
  diasDelMes: { fecha: string; dia: number; activo: boolean }[] = [];

  // Modal Admin
  mostrarAdmin = false;
  cargandoAdmin = false;
  creandoUsuario = false;
  usuariosAdmin: any[] = [];
  marcasAdmin: { marcaId: string; nombre: string }[] = [];
  nuevoUsuario = {
    nombre: '',
    email: '',
    password: '',
    rol: 'vendedor',
    marcasPermitidas: [] as string[]
  };

  @ViewChild('graficoCanvas') graficoCanvas?: ElementRef<HTMLCanvasElement>;
  private chart?: Chart;

  constructor() {
    const guardada = localStorage.getItem('tiendaSeleccionada');
    if (guardada) {
      try {
        this.tiendaSeleccionada = JSON.parse(guardada);
      } catch {
        localStorage.removeItem('tiendaSeleccionada');
      }
    }
    this.cargarTiendas();

    this.api.usuarioActual$.subscribe((user: any) => {
      this.usuarioLogueado = !!user;
      if (user) {
        this.iniciandoSesion = false;
        this.cargarDashboard();
      }
      this.cdr.detectChanges();
    });
  }

  get esAdmin(): boolean {
    return this.rolUsuario === 'admin_tenant' || this.rolUsuario === 'superadmin';
  }

  get fechaFormateadaTexto(): string {
    const [, mes, dia] = this.fechaSeleccionada.split('-');
    const meses = [
      'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
      'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
    ];
    return `${Number(dia)} de ${meses[Number(mes) - 1] || ''}`;
  }

  get nombreMesActual(): string {
    const [, mes] = this.fechaSeleccionada.split('-');
    const meses = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    return meses[Number(mes) - 1] || '';
  }

  get subtituloHeader(): string {
    const tiendaNombre = this.tiendaSeleccionada?.nombre?.toUpperCase() || 'PERFUMERÍA';
    if (this.marcas.length === 1) {
      return `${tiendaNombre} · ${this.marcas[0].nombre.toUpperCase()}`;
    }
    return `${tiendaNombre} · PERFUMERÍA`;
  }

  private sanitizarCorreo(valor: string): string {
    return valor
      .trim()
      .toLowerCase()
      .replace(/[<>"'`\\;]/g, '');
  }

  private mapearErrorAuth(err: any): string {
    const code = err?.code || '';
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
      case 'auth/invalid-email':
        return 'Correo o contraseña incorrectos.';
      case 'auth/missing-password':
        return 'Ingresa tu contraseña para continuar.';
      case 'auth/missing-email':
        return 'Ingresa tu correo electrónico.';
      case 'auth/too-many-requests':
        return 'Demasiados intentos fallidos. Espera unos minutos e inténtalo nuevamente.';
      case 'auth/user-disabled':
        return 'Tu cuenta está deshabilitada. Contacta al administrador.';
      case 'auth/network-request-failed':
        return 'Sin conexión. Revisa tu internet e inténtalo de nuevo.';
      default:
        return 'No se pudo iniciar sesión. Verifica tus datos e inténtalo nuevamente.';
    }
  }

  iniciarSesion() {
    if (this.iniciandoSesion) return;

    const ahora = Date.now();
    if (ahora < this.bloqueadoHasta) {
      const seg = Math.ceil((this.bloqueadoHasta - ahora) / 1000);
      this.errorMsg = `Demasiados intentos. Intenta nuevamente en ${seg} segundos.`;
      this.cdr.detectChanges();
      return;
    }

    this.errorMsg = '';
    this.mensajeOk = '';

    const correoLimpio = this.sanitizarCorreo(this.email);
    const regexEmail = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

    if (!correoLimpio) {
      this.errorMsg = 'Ingresa tu correo electrónico.';
      this.cdr.detectChanges();
      return;
    }
    if (!regexEmail.test(correoLimpio) || correoLimpio.length > 100) {
      this.errorMsg = 'El formato del correo electrónico no es válido.';
      this.cdr.detectChanges();
      return;
    }
    if (!this.password || this.password.trim().length === 0) {
      this.errorMsg = 'Ingresa tu contraseña para continuar.';
      this.cdr.detectChanges();
      return;
    }
    if (this.password.length > 128) {
      this.errorMsg = 'La contraseña excede la longitud permitida.';
      this.cdr.detectChanges();
      return;
    }

    this.iniciandoSesion = true;
    this.cdr.detectChanges();

    this.api.login(correoLimpio, this.password).subscribe({
      next: () => {
        this.intentosFallidos = 0;
        this.iniciandoSesion = false;
        this.password = '';
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.intentosFallidos++;
        if (this.intentosFallidos >= 5) {
          this.bloqueadoHasta = Date.now() + 30000;
          this.intentosFallidos = 0;
          this.errorMsg = 'Demasiados intentos fallidos. Espera 30 segundos para reintentar.';
        } else {
          this.errorMsg = this.mapearErrorAuth(err);
        }
        this.iniciandoSesion = false;
        this.cdr.detectChanges();
      }
    });
  }

  cerrarSesion() {
    this.marcas = [];
    this.historialMes = [];
    this.marcaSeleccionada = null;
    this.montosInput = {};
    this.rolUsuario = '';
    this.api.logout().subscribe();
  }

  cargarDashboard() {
    this.cargando = true;
    this.errorMsg = '';
    this.cdr.detectChanges();

    this.api.obtenerDashboard(this.fechaSeleccionada, this.tiendaSeleccionada?.id || '').subscribe({
      next: (res: any) => {
        this.rolUsuario = res.rol || '';
        this.diasRestantes = res.diasRestantes || 0;
        this.totalMetaHoy = res.totalMetaHoy || 0;
        this.totalVendidoHoy = res.totalVendidoHoy || 0;
        this.marcas = res.marcas || [];
        this.historialMes = res.historialMes || [];

        this.montosInput = {};
        this.marcas.forEach((m) => {
          const v = Number(m.vendidoHoy || 0);
          this.montosInput[m.marcaId] = v > 0 ? this.formatearPesos(v) : '';
        });

        if (this.marcas.length > 0) {
          const actualId = this.marcaSeleccionada?.marcaId;
          this.marcaSeleccionada =
            this.marcas.find((m) => m.marcaId === actualId) || this.marcas[0];
          setTimeout(() => this.renderizarGrafico(), 50);
        } else {
          this.marcaSeleccionada = null;
          if (this.chart) this.chart.destroy();
        }
        this.cargando = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.errorMsg = 'Error cargando dashboard: ' + (err?.error?.detalle || err?.error?.error || err?.message);
        this.cargando = false;
        this.cdr.detectChanges();
      }
    });
  }

  guardarTodasLasVentas() {
    if (this.marcas.length === 0 || this.guardando) return;

    this.guardando = true;
    this.mensajeOk = '';
    this.errorMsg = '';
    this.cdr.detectChanges();

    const ventas = this.marcas.map((m) => ({
      marcaId: m.marcaId,
      montoVendido: this.obtenerMontoNumerico(m.marcaId) // <-- CORREGIDO
    }));

    this.api.registrarVentasLote(this.fechaSeleccionada, ventas).subscribe({
      next: () => {
        this.mensajeOk = this.marcas.length === 1
          ? `Venta de ${this.marcas[0].nombre} guardada correctamente.`
          : 'Ventas del día guardadas correctamente.';
        this.guardando = false;
        this.cargarDashboard();
        setTimeout(() => {
          this.mensajeOk = '';
          this.cdr.detectChanges();
        }, 3000);
      },
      error: (err: any) => {
        this.errorMsg = 'Error guardando ventas: ' + (err?.error?.detalle || err?.error?.error || err?.message);
        this.guardando = false;
        this.cdr.detectChanges();
      }
    });
  }

  seleccionarMarcaGrafico(marca: any) {
    this.marcaSeleccionada = marca;
    this.cdr.detectChanges();
    setTimeout(() => this.renderizarGrafico(), 50);
  }

  private renderizarGrafico() {
    if (!this.graficoCanvas || !this.marcaSeleccionada) return;
    if (this.chart) this.chart.destroy();

    const serie = this.marcaSeleccionada.serieDiaria || [];
    const labels = serie.map((s: any) => s.fecha.slice(8));
    const ideal = serie.map((s: any) => s.idealAcumulado);
    const real = serie.map((s: any) => s.realAcumulado);

    this.chart = new Chart(this.graficoCanvas.nativeElement, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Meta Acumulada Ideal',
            data: ideal,
            borderColor: '#9c8f83',
            borderDash: [5, 5],
            tension: 0.2,
            fill: false
          },
          {
            label: `Venta Real (${this.marcaSeleccionada.nombre})`,
            data: real,
            borderColor: this.marcaSeleccionada.colorHex || '#6f1d34',
            backgroundColor: this.marcaSeleccionada.colorHex || '#6f1d34',
            tension: 0.25,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        plugins: {
          legend: { position: 'top' }
        }
      }
    });
  }

  abrirConfiguracion() {
    const [anioStr, mesStr] = this.fechaSeleccionada.split('-');
    const anio = Number(anioStr);
    const mes = Number(mesStr);

    this.mostrarConfig = true;
    this.cargandoConfig = true;
    this.cdr.detectChanges();

    this.api.obtenerConfig(anio, mes).subscribe({
      next: (res: any) => {
        this.configMetas = res.metas || [];
        const activos = new Set<string>(res.diasLaborables || []);
        const totalDias = new Date(anio, mes, 0).getDate();
        const mm = String(mes).padStart(2, '0');

        this.diasDelMes = [];
        for (let d = 1; d <= totalDias; d++) {
          const fecha = `${anio}-${mm}-${String(d).padStart(2, '0')}`;
          this.diasDelMes.push({ fecha, dia: d, activo: activos.has(fecha) });
        }
        this.cargandoConfig = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.errorMsg = 'Error cargando configuración: ' + (err?.error?.detalle || err?.message);
        this.cargandoConfig = false;
        this.mostrarConfig = false;
        this.cdr.detectChanges();
      }
    });
  }

  cerrarConfiguracion() {
    this.mostrarConfig = false;
    this.cdr.detectChanges();
  }

  alternarDia(dia: { fecha: string; dia: number; activo: boolean }) {
    dia.activo = !dia.activo;
    this.cdr.detectChanges();
  }

  guardarConfiguracion() {
    const [anioStr, mesStr] = this.fechaSeleccionada.split('-');
    const anio = Number(anioStr);
    const mes = Number(mesStr);

    this.guardandoConfig = true;
    this.errorMsg = '';
    this.cdr.detectChanges();

    const diasLaborables = this.diasDelMes.filter((d) => d.activo).map((d) => d.fecha);
    const metas = this.configMetas.map((m) => ({
      marcaId: m.marcaId,
      montoObjetivo: Number(m.montoObjetivo || 0)
    }));

    this.api.guardarMetasMes(anio, mes, metas).subscribe({
      next: () => {
        this.api.guardarCalendarioMes(anio, mes, diasLaborables).subscribe({
          next: () => {
            this.guardandoConfig = false;
            this.mostrarConfig = false;
            this.mensajeOk = 'Metas y calendario laboral actualizados.';
            this.cargarDashboard();
            setTimeout(() => {
              this.mensajeOk = '';
              this.cdr.detectChanges();
            }, 3000);
          },
          error: (err: any) => {
            this.errorMsg = 'Error guardando calendario: ' + (err?.error?.error || err?.message);
            this.guardandoConfig = false;
            this.cdr.detectChanges();
          }
        });
      },
      error: (err: any) => {
        this.errorMsg = 'Error guardando metas: ' + (err?.error?.error || err?.message);
        this.guardandoConfig = false;
        this.cdr.detectChanges();
      }
    });
  }

  // --- RECUPERACIÓN DE CONTRASEÑA ---
  recuperarContrasena() {
    const correo = this.sanitizarCorreo(this.email);
    if (!correo) {
      this.errorMsg = 'Escribe tu correo primero para enviarte el enlace.';
      this.cdr.detectChanges();
      return;
    }

    this.errorMsg = '';
    this.mensajeOk = '';
    this.recuperandoPassword = true;
    this.cdr.detectChanges();

    this.api.enviarRecuperacionPassword(correo).subscribe({
      next: () => {
        this.mensajeOk = `Te enviamos un correo a ${correo} para restablecer tu contraseña.`;
        this.recuperandoPassword = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.errorMsg = 'No se pudo enviar el correo. Verifica que esté bien escrito.';
        this.recuperandoPassword = false;
        this.cdr.detectChanges();
      }
    });
  }

  // --- PANEL ADMIN ---
  abrirAdmin() {
    this.mostrarAdmin = true;
    this.cargarUsuariosAdmin();
  }

  cerrarAdmin() {
    this.mostrarAdmin = false;
    this.cdr.detectChanges();
  }

  cargarUsuariosAdmin() {
    this.cargandoAdmin = true;
    this.cdr.detectChanges();

    this.api.listarUsuariosAdmin().subscribe({
      next: (res: any) => {
        this.usuariosAdmin = res.usuarios || [];
        this.marcasAdmin = res.marcas || [];
        this.cargandoAdmin = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.errorMsg = err?.error?.error || 'Error cargando usuarios';
        this.cargandoAdmin = false;
        this.mostrarAdmin = false;
        this.cdr.detectChanges();
      }
    });
  }

  alternarMarcaNuevoUsuario(marcaId: string) {
    const lista = this.nuevoUsuario.marcasPermitidas;
    const idx = lista.indexOf(marcaId);
    if (idx >= 0) lista.splice(idx, 1);
    else lista.push(marcaId);
  }

  crearUsuario() {
    if (!this.nuevoUsuario.nombre || !this.nuevoUsuario.email || !this.nuevoUsuario.password) {
      this.errorMsg = 'Completa nombre, correo y contraseña.';
      this.cdr.detectChanges();
      return;
    }

    this.creandoUsuario = true;
    this.errorMsg = '';
    this.cdr.detectChanges();

    this.api.crearUsuarioAdmin({ ...this.nuevoUsuario }).subscribe({
      next: () => {
        this.creandoUsuario = false;
        this.nuevoUsuario = { nombre: '', email: '', password: '', rol: 'vendedor', marcasPermitidas: [] };
        this.mensajeOk = 'Usuario creado correctamente.';
        this.cargarUsuariosAdmin();
        setTimeout(() => { this.mensajeOk = ''; this.cdr.detectChanges(); }, 3000);
      },
      error: (err: any) => {
        this.errorMsg = err?.error?.error || 'Error creando usuario';
        this.creandoUsuario = false;
        this.cdr.detectChanges();
      }
    });
  }

  toggleActivoUsuario(u: any) {
    const accion = u.activo ? 'desactivar' : 'activar';
    const confirmar = window.confirm(
      `¿Seguro que deseas ${accion} la cuenta de ${u.nombre} (${u.email})?`
    );
    if (!confirmar) return;

    this.errorMsg = '';
    this.mensajeOk = '';
    u.actualizando = true;
    this.cdr.detectChanges();

    this.api.actualizarUsuarioAdmin(u.uid, { activo: !u.activo }).subscribe({
      next: () => {
        u.activo = !u.activo;
        u.actualizando = false;
        this.mensajeOk = u.activo
          ? `Usuario ${u.nombre} activado correctamente.`
          : `Usuario ${u.nombre} desactivado correctamente.`;
        this.cdr.detectChanges();
        setTimeout(() => {
          this.mensajeOk = '';
          this.cdr.detectChanges();
        }, 3000);
      },
      error: (err: any) => {
        u.actualizando = false;
        this.errorMsg = err?.error?.error || 'No se pudo actualizar el estado del usuario.';
        this.cdr.detectChanges();
      }
    });
  }

  limitarTexto(event: Event, maxLargo: number): string {
    const input = event.target as HTMLInputElement;
    if (input.value.length > maxLargo) {
      input.value = input.value.slice(0, maxLargo);
    }
    return input.value;
  }

  // Selector de tiendas
  cargarTiendas() {
    this.cargandoTiendas = true;
    this.api.obtenerTiendas().subscribe({
      next: (res) => {
        this.tiendas = res.tiendas || [];
        this.cargandoTiendas = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.cargandoTiendas = false;
        this.cdr.detectChanges();
      }
    });
  }

  seleccionarTienda(tienda: { id: string; nombre: string; slug: string }) {
    this.tiendaSeleccionada = tienda;
    localStorage.setItem('tiendaSeleccionada', JSON.stringify(tienda));
    this.errorMsg = '';
    this.mensajeOk = '';
    this.cdr.detectChanges();
  }

  cambiarTienda() {
    this.tiendaSeleccionada = null;
    localStorage.removeItem('tiendaSeleccionada');
    this.errorMsg = '';
    this.mensajeOk = '';
    this.cdr.detectChanges();
  }

  // Formatea cualquier número con puntos de miles (ej: 2500000 -> "2.500.000")
  formatearPesos(valor: number): string {
    return Math.round(Number(valor || 0)).toLocaleString('es-CL');
  }

  // Convierte un texto con puntos a número puro (ej: "2.500.000" -> 2500000)
  obtenerMontoNumerico(marcaId: string): number {
    const limpio = String(this.montosInput[marcaId] || '').replace(/\D/g, '');
    return limpio ? Number(limpio) : 0;
  }

  // Se ejecuta al escribir en el input: deja solo números y pone puntos en vivo
  onMontoInput(marcaId: string, event: Event) {
    const input = event.target as HTMLInputElement;
    const soloDigitos = input.value.replace(/\D/g, '');
    if (!soloDigitos) {
      this.montosInput[marcaId] = '';
      input.value = '';
      return;
    }
    const formateado = Number(soloDigitos).toLocaleString('es-CL');
    this.montosInput[marcaId] = formateado;
    input.value = formateado;
  }

  // Calcula cuánto falta para la meta de ese día en esa marca
  calcularFaltanteMarca(m: any): number {
    const vendido = this.obtenerMontoNumerico(m.marcaId);
    return Math.max(0, Math.round(Number(m.cuotaSugeridaHoy || 0) - vendido));
  }

  // Calcula cuánto dinero se superó la meta del día (ej: si meta=2.500.000 y venta=3.000.000 -> 500.000)
  calcularExcedenteMarca(m: any): number {
    const vendido = this.obtenerMontoNumerico(m.marcaId);
    const cuota = Math.round(Number(m.cuotaSugeridaHoy || 0));
    return vendido > cuota ? vendido - cuota : 0;
  }
}