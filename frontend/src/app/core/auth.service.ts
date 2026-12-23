import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { User } from './models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal<User | undefined>(undefined);
  readonly currentUser = this.session.asReadonly();

  async restoreSession() {
    try { sessionStorage.removeItem('poketabla:session'); } catch { /* Storage is optional. */ }
    try { await this.checkSession(); } catch { this.clear(); }
  }

  async login(email: string, password: string) {
    const { user } = await this.request<{ user: User }>('POST', '/login', { email, password });
    this.session.set(user);
    return user;
  }

  async logout() {
    await this.request('POST', '/logout');
    this.clear();
  }

  async changePassword(currentPassword: string, newPassword: string) {
    const session = this.session();
    try {
      const { user } = await this.request<{ user: User }>('POST', '/change-password', { currentPassword, newPassword });
      this.session.set(user);
      return user;
    } catch (error) {
      this.recoverSession(error, session);
      throw error;
    }
  }

  clear() {
    this.session.set(undefined);
  }

  async checkSession() {
    const session = this.session();
    const { user } = await this.request<{ user: User }>('GET', '/me');
    if (this.session() === session) this.session.set(user);
    return user;
  }

  recoverSession(error: unknown, user: User | undefined) {
    if (user && this.session() === user && error instanceof HttpErrorResponse && error.status === 401) {
      this.clear();
      void this.router.navigate(['/login'], { queryParams: { motivo: 'sesion' } });
    }
  }

  private request<T>(method: string, url: string, body?: unknown) {
    return firstValueFrom(this.http.request<T>(method, '/api' + url, { body, withCredentials: true }));
  }
}

export const passwordChangePath = '/cambiar-contrasena';
export const adminHome = (user: User) => user.mustChangePassword ? passwordChangePath
  : user.role === 'SUPER_ADMIN' ? '/superadmin' : '/admin';
