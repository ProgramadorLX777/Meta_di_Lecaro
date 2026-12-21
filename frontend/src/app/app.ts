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

  // Login
  email = 'consultor1.df@test.com';
  password = '';
  errorMsg = '';
  iniciandoSesion = false;

  // Estado
  usuarioLogueado = false;
  rolUsuario = ''; // <-- AGREGADO
  fechaSeleccionada = '2026-12-18';
  diasRestantes = 0;
  totalMetaHoy = 0;
  totalVendidoHoy = 0;
  marcas: any[] = [];
  historialMes: any[] = [];
  mostrarHistorial = true;
  marcaSeleccionada: any = null;
  montosInput: Record<string, number> = {};
  cargando = false;
  guardando = false;
  mensajeOk = '';

  // Recuperar contraseña <-- AGREGADO
  recuperandoPassword = false;

  // Modal Configuración
  mostrarConfig = false;
  cargandoConfig = false;
  guardandoConfig = false;
  configMetas: { marcaId: string; nombre: string; montoObjetivo: number }[] = [];
  diasDelMes: { fecha: string; dia: number; activo: boolean }[] = [];

  // Modal Admin <-- AGREGADO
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
    this.api.usuarioActual$.subscribe((user: any) => {
      this.usuarioLogueado = !!user;
      if (user) {
        this.iniciandoSesion = false;
        this.cargarDashboard();
      }
      this.cdr.detectChanges();
    });
  }

  get esAdmin(): boolean { // <-- AGREGADO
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
    if (this.marcas.length === 1) {
      return `FALABELLA · ${this.marcas[0].nombre.toUpperCase()}`;
    }
    return 'FALABELLA · PERFUMERÍA';
  }

  // Control básico anti-fuerza bruta en cliente
  intentosFallidos = 0;
  bloqueadoHasta = 0;

  private sanitizarCorreo(valor: string): string {
    return valor
      .trim()
      .toLowerCase()
      .replace(/[<>"'`\\;]/g, ''); // Elimina caracteres usados en XSS / inyección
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

    // 1. Sanitización y validación de correo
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

    // 2. Validación de contraseña (NO se recorta ni altera para respetar caracteres válidos)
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
        this.password = ''; // Limpia la contraseña de memoria tras entrar
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.intentosFallidos++;
        if (this.intentosFallidos >= 5) {
          this.bloqueadoHasta = Date.now() + 30000; // 30 segundos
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

    this.api.obtenerDashboard(this.fechaSeleccionada).subscribe({
      next: (res: any) => {
        this.rolUsuario = res.rol || ''; // <-- AGREGADO
        this.diasRestantes = res.diasRestantes || 0;
        this.totalMetaHoy = res.totalMetaHoy || 0;
        this.totalVendidoHoy = res.totalVendidoHoy || 0;
        this.marcas = res.marcas || [];
        this.historialMes = res.historialMes || [];

        this.montosInput = {};
        this.marcas.forEach((m) => {
          this.montosInput[m.marcaId] = m.vendidoHoy || 0;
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
      montoVendido: Number(this.montosInput[m.marcaId] || 0)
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

  // --- RECUPERACIÓN DE CONTRASEÑA --- <-- AGREGADO
  recuperarContrasena() {
    const correo = this.email.trim();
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
      error: (err: any) => {
        this.errorMsg = 'No se pudo enviar el correo: ' + (err?.message || err);
        this.recuperandoPassword = false;
        this.cdr.detectChanges();
      }
    });
  }

  // --- PANEL ADMIN --- <-- AGREGADO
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
}