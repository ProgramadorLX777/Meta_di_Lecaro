import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  type User
} from 'firebase/auth';
import { BehaviorSubject, from, map, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private app = initializeApp(environment.firebaseConfig);
  private auth = getAuth(this.app);

  usuarioActual$ = new BehaviorSubject<User | null>(null);

  constructor() {
    onAuthStateChanged(this.auth, (user) => {
      this.usuarioActual$.next(user);
    });
  }

  login(email: string, password: string) {
    return from(signInWithEmailAndPassword(this.auth, email, password));
  }

  logout() {
    return from(signOut(this.auth));
  }

  private getAuthHeaders() {
    const user = this.auth.currentUser;
    if (!user) {
      throw new Error('Usuario no autenticado');
    }
    return from(user.getIdToken()).pipe(
      map((token) => new HttpHeaders({ Authorization: `Bearer ${token}` }))
    );
  }

  // <-- AGREGADO: Lista pública de tiendas (Falabella, Paris, Ripley) antes del login
  obtenerTiendas() {
    return this.http.get<{ tiendas: { id: string; nombre: string; slug: string }[] }>(
      `${environment.apiUrl}/tiendas`
    );
  }
  // <-- FIN AGREGADO

  // <-- MODIFICADO: Ahora recibe tiendaId para filtrar las marcas según la tienda elegida
  obtenerDashboard(fecha: string, tiendaId = '') {
    const query = tiendaId
      ? `fecha=${fecha}&tiendaId=${encodeURIComponent(tiendaId)}`
      : `fecha=${fecha}`;
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.get<any>(`${environment.apiUrl}/dashboard?${query}`, { headers })
      )
    );
  }
  // <-- FIN MODIFICADO

  registrarVenta(payload: {
    marcaId: string;
    fecha: string;
    montoVendido: number;
    observacion?: string;
  }) {
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.post<any>(`${environment.apiUrl}/ventas`, payload, { headers })
      )
    );
  }

  registrarVentasLote(fecha: string, ventas: { marcaId: string; montoVendido: number }[]) {
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.post<any>(`${environment.apiUrl}/ventas/lote`, { fecha, ventas }, { headers })
      )
    );
  }

  obtenerConfig(anio: number, mes: number) {
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.get<any>(`${environment.apiUrl}/config?anio=${anio}&mes=${mes}`, { headers })
      )
    );
  }

  guardarMetasMes(anio: number, mes: number, metas: { marcaId: string; montoObjetivo: number }[]) {
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.post<any>(`${environment.apiUrl}/config/metas`, { anio, mes, metas }, { headers })
      )
    );
  }

  guardarCalendarioMes(anio: number, mes: number, diasLaborables: string[]) {
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.post<any>(`${environment.apiUrl}/config/calendario`, { anio, mes, diasLaborables }, { headers })
      )
    );
  }

  // Recuperación de contraseña
  enviarRecuperacionPassword(email: string) {
    return from(sendPasswordResetEmail(this.auth, email.trim()));
  }

  // Panel Admin
  listarUsuariosAdmin() {
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.get<any>(`${environment.apiUrl}/admin/usuarios`, { headers })
      )
    );
  }

  crearUsuarioAdmin(payload: {
    email: string;
    password: string;
    nombre: string;
    rol: string;
    marcasPermitidas: string[];
  }) {
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.post<any>(`${environment.apiUrl}/admin/usuarios`, payload, { headers })
      )
    );
  }

  actualizarUsuarioAdmin(uid: string, payload: { activo?: boolean; marcasPermitidas?: string[] }) {
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.patch<any>(`${environment.apiUrl}/admin/usuarios/${uid}`, payload, { headers })
      )
    );
  }
}