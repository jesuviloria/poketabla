import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { User } from './models';

interface Session { user: User; token: string; }
const sessionKey = 'poketabla:session';
function readSession(): Session | null {
  try { return JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null'); }
  catch { return null; }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal(readSession());
  readonly currentUser = () => this.session()?.user;

  async login(email: string, password: string) {
    const session = await this.request<Session>('POST', '/login', { email, password });
    sessionStorage.setItem(sessionKey, JSON.stringify(session));
    this.session.set(session);
    return session.user;
  }

  clear() {
    sessionStorage.removeItem(sessionKey);
    this.session.set(null);
  }

  async checkSession() {
    const session = this.session();
    const user = await this.request<User>('GET', '/admin/session');
    if (session && this.session() === session) {
      const verified = { ...session, user };
      sessionStorage.setItem(sessionKey, JSON.stringify(verified));
      this.session.set(verified);
    }
    return user;
  }

  get token() { return this.session()?.token; }

  recoverSession(error: unknown, token: string | undefined) {
    if (token && this.session()?.token === token && error instanceof HttpErrorResponse && error.status === 401) {
      this.clear();
      void this.router.navigate(['/login'], { queryParams: { motivo: 'sesion' } });
    }
  }

  private request<T>(method: string, url: string, body?: unknown) {
    const token = this.token;
    const headers = token ? { Authorization: 'Bearer ' + token } : undefined;
    return firstValueFrom(this.http.request<T>(method, '/api' + url, { body, headers }));
  }
}

export const adminHome = (user: User) => user.role === 'SUPER_ADMIN' ? '/superadmin' : '/admin';
