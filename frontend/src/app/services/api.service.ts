import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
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

  obtenerDashboard(fecha: string) {
    return this.getAuthHeaders().pipe(
      switchMap((headers) =>
        this.http.get<any>(`${environment.apiUrl}/dashboard?fecha=${fecha}`, { headers })
      )
    );
  }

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
}