import { Component, ElementRef, ViewChild, inject } from '@angular/core';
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

  // Login
  email = 'jorge@test.com';
  password = '';
  errorMsg = '';

  // Estado del Dashboard
  usuarioLogueado = false;
  fechaSeleccionada = '2026-12-18';
  marcas: any[] = [];
  marcaSeleccionada: any = null;
  montosInput: Record<string, number> = {};
  cargando = false;

  @ViewChild('graficoCanvas') graficoCanvas?: ElementRef<HTMLCanvasElement>;
  private chart?: Chart;

  constructor() {
    this.api.usuarioActual$.subscribe((user: any) => {
      this.usuarioLogueado = !!user;
      if (user) this.cargarDashboard();
    });
  }

  iniciarSesion() {
    this.errorMsg = '';
    this.api.login(this.email, this.password).subscribe({
      error: (err: any) => {
        this.errorMsg = 'Credenciales inválidas: ' + (err?.message || err);
      }
    });
  }

  cerrarSesion() {
    this.api.logout().subscribe();
  }

  cargarDashboard() {
    this.cargando = true;
    this.api.obtenerDashboard(this.fechaSeleccionada).subscribe({
      next: (res: any) => {
        this.marcas = res.marcas || [];
        this.marcas.forEach((m) => {
          this.montosInput[m.marcaId] = m.vendidoHoy || 0;
        });

        if (this.marcas.length > 0) {
          const actualId = this.marcaSeleccionada?.marcaId;
          this.marcaSeleccionada =
            this.marcas.find((m) => m.marcaId === actualId) || this.marcas[0];
          setTimeout(() => this.renderizarGrafico(), 50);
        }
        this.cargando = false;
      },
      error: (err: any) => {
        this.errorMsg = 'Error cargando dashboard: ' + (err?.error?.error || err?.message);
        this.cargando = false;
      }
    });
  }

  guardarVenta(marcaId: string) {
    const montoVendido = Number(this.montosInput[marcaId] || 0);
    this.api.registrarVenta({
      marcaId,
      fecha: this.fechaSeleccionada,
      montoVendido
    }).subscribe({
      next: () => this.cargarDashboard(),
      error: (err: any) => {
        this.errorMsg = 'Error guardando venta: ' + (err?.error?.error || err?.message);
      }
    });
  }

  seleccionarMarcaGrafico(marca: any) {
    this.marcaSeleccionada = marca;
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
            borderColor: '#94A3B8',
            borderDash: [5, 5],
            tension: 0.2,
            fill: false
          },
          {
            label: `Venta Real (${this.marcaSeleccionada.nombre})`,
            data: real,
            borderColor: this.marcaSeleccionada.colorHex || '#2563EB',
            backgroundColor: this.marcaSeleccionada.colorHex || '#2563EB',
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
}