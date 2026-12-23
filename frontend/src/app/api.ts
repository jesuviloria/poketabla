import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

export interface Store { id: string; name: string; city: string; tournamentCount: number; }
export interface ManagedStore { id: string; name: string; city: string; code: string; active: boolean; }
export interface User {
  id: string; name: string; email: string; active: boolean;
  role: 'SUPER_ADMIN' | 'STORE_ADMIN'; storeId?: string;
}
export interface Player {
  position: number; name: string; popId: string; category: string;
  wins: number; ties: number; losses: number; points: number;
}
export interface Tournament { id: string; name: string; active: boolean; playerCount: number; }
export interface StandingsView { store: Store; tournaments: (Tournament & { players: Player[] })[]; }
export interface Upload {
  id: string; tournamentId: string; filename: string; mode: 'replace' | 'accumulate'; rows: number; at: string;
}
export interface StorePanel { store: ManagedStore; tournaments: Tournament[]; uploads: Upload[]; }
export interface Dashboard {
  stores: ManagedStore[]; users: User[];
  stats: { stores: number; tournaments: number; players: number; uploads: number };
}
interface Session { user: User; token: string; }
const sessionKey = 'poketabla:session';
function readSession(): Session | null {
  try { return JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null'); }
  catch { return null; }
}

export function errorText(error: unknown): string {
  return error instanceof HttpErrorResponse && typeof error.error?.error === 'string'
    ? error.error.error : 'No se pudo completar la solicitud. Inténtalo de nuevo.';
}

const storeCode = (id: string) => 'poketabla:code:' + id;

export function savedStoreCode(id: string) {
  try { return localStorage.getItem(storeCode(id)); }
  catch { return null; }
}

export function saveStoreCode(id: string, code: string) {
  try { localStorage.setItem(storeCode(id), code); }
  catch { /* Persistent storage is optional. */ }
}

function clearStoreCode(id: string) {
  try { localStorage.removeItem(storeCode(id)); }
  catch { /* Persistent storage is optional. */ }
}

export const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();

@Injectable({ providedIn: 'root' })
export class Api {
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

  private recoverSession(error: unknown, token: string | undefined) {
    if (token && this.session()?.token === token && error instanceof HttpErrorResponse && error.status === 401) {
      this.clear();
      void this.router.navigate(['/login'], { queryParams: { motivo: 'sesion' } });
    }
  }

  async storeStandings(id: string, code: string) {
    try { return await this.request<StandingsView>('POST', '/stores/' + encodeURIComponent(id) + '/standings', { code }); }
    catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 403 && savedStoreCode(id) === code) {
        clearStoreCode(id);
      }
      throw error;
    }
  }

  async request<T>(method: string, url: string, body?: unknown): Promise<T> {
    const token = this.session()?.token;
    const headers = token ? { Authorization: 'Bearer ' + token } : undefined;
    try { return await firstValueFrom(this.http.request<T>(method, '/api' + url, { body, headers })); }
    catch (error) {
      if (url !== '/login' && url !== '/admin/session') this.recoverSession(error, token);
      throw error;
    }
  }

  async download(url: string) {
    const token = this.session()?.token;
    let blob: Blob;
    try {
      blob = await firstValueFrom(this.http.get('/api' + url, {
        headers: token ? { Authorization: 'Bearer ' + token } : undefined, responseType: 'blob'
      }));
    } catch (error) {
      this.recoverSession(error, token);
      throw error;
    }
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = 'plantilla-poketabla.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
}

export const adminHome = (user: User) => user.role === 'SUPER_ADMIN' ? '/superadmin' : '/admin';
