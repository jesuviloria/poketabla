import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { CanActivateFn, Router, RouterLink, RouterOutlet, Routes } from '@angular/router';
import { adminHome, Api, User } from './api';
import { Directory } from './directory';
import { Login } from './login';
import { Standings } from './standings';
import { StoreAdmin } from './store-admin';
import { SuperAdmin } from './super-admin';

const roleGuard = (ownerOnly: boolean): CanActivateFn => async () => {
  const api = inject(Api);
  const router = inject(Router);
  if (api.currentUser()) {
    try {
      const user = await api.request<User>('GET', '/admin/session');
      return !ownerOnly || user.role === 'SUPER_ADMIN' ? true : router.parseUrl('/admin');
    } catch { api.clear(); }
  }
  return router.parseUrl('/login');
};

export const routes: Routes = [
  { path: '', component: Directory, title: 'Tiendas · PokeTabla' },
  { path: 'tienda/:id', component: Standings, title: 'Clasificación · PokeTabla' },
  { path: 'stores/:slug', component: Standings, title: 'Clasificación · PokeTabla' },
  { path: 'login', component: Login, title: 'Iniciar sesión · PokeTabla' },
  { path: 'admin', component: StoreAdmin, canActivate: [roleGuard(false)], title: 'Administrar tienda · PokeTabla' },
  { path: 'admin/:id', component: StoreAdmin, canActivate: [roleGuard(true)], title: 'Administrar tienda · PokeTabla' },
  { path: 'superadmin', component: SuperAdmin, canActivate: [roleGuard(true)], title: 'Administración general · PokeTabla' },
  { path: 'superadmin/tienda/:id', component: Standings, canActivate: [roleGuard(true)], title: 'Soporte · PokeTabla' },
  { path: '**', redirectTo: '' }
];

@Component({
  selector: 'pt-root',
  imports: [RouterLink, RouterOutlet, MatButtonModule],
  template: `
    <header class="site-header">
      <nav class="wrap row between" aria-label="Navegación principal">
        <a class="brand" routerLink="/" aria-label="PokeTabla: inicio"><span class="brand-mark" aria-hidden="true">✦</span> Poke<span>Tabla</span></a>
        <div class="row nav-links">
          <a mat-button routerLink="/">Tiendas</a>
          @if (api.currentUser(); as user) {
            <a mat-button [routerLink]="adminHome(user)">Mi panel</a>
            <button mat-stroked-button (click)="logout()">Cerrar sesión</button>
          } @else {
            <a mat-stroked-button routerLink="/login">Administración</a>
          }
        </div>
      </nav>
    </header>
    <main><router-outlet /></main>
    <footer><div class="wrap row between"><strong>PokeTabla</strong><span>Plataforma independiente de torneos Pokémon TCG</span></div></footer>
  `,
  styles: `
    :host { min-height: 100dvh; display: flex; flex-direction: column; }
    main { flex: 1; }
    .site-header { background: #101b2c; color: white; }
    nav { min-height: 70px; padding-block: 9px; }
    .brand { text-decoration: none; color: white; font-size: 1.28rem; font-weight: 900; letter-spacing: -.04em; display: flex; align-items: center; }
    .brand > span:last-child { color: var(--gold); }
    .brand .brand-mark { display: grid; place-items: center; width: 33px; height: 33px; border-radius: 10px; margin-right: 10px; color: #101b2c; background: var(--gold); }
    .nav-links { gap: 4px; }
    .nav-links a, .nav-links button { color: white; }
    .nav-links [mat-stroked-button] { border-color: #57647b; }
    footer { border-top: 1px solid var(--line); color: var(--muted); font-size: .82rem; padding: 22px 0; }
    footer strong { color: var(--ink); }
  `
})
export class App {
  readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly adminHome = adminHome;
  logout() { this.api.clear(); void this.router.navigateByUrl('/'); }
}
