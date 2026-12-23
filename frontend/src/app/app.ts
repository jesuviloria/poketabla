import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { CanActivateFn, Router, RouterLink, RouterOutlet, Routes } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { adminHome, Api } from './api';
import { Directory } from './directory';
import { Login } from './login';
import { Standings } from './standings';
import { StoreAdmin } from './store-admin';
import { SuperAdmin } from './super-admin';

const roleGuard = (scope: 'store' | 'owner'): CanActivateFn => async (route) => {
  const api = inject(Api);
  const router = inject(Router);
  const login = (motivo: string) => router.createUrlTree(['/login'], { queryParams: { motivo } });
  if (!api.currentUser()) return login('acceso');

  try {
    const user = await api.checkSession();
    if (user.role === 'STORE_ADMIN') {
      const id = route.paramMap.get('id');
      const aviso = scope === 'owner' ? 'superadmin' : id && id !== user.storeId ? 'tienda' : null;
      if (aviso) return router.createUrlTree(['/admin'], { queryParams: { aviso } });
    }
    return true;
  } catch (error) {
    if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
      api.clear();
      return login(error.status === 401 ? 'sesion' : 'tienda-inactiva');
    }
    return login('verificacion');
  }
};

export const routes: Routes = [
  { path: '', component: Directory, title: 'Tiendas · PokeTabla' },
  { path: 'tienda/:id', component: Standings, title: 'Clasificación · PokeTabla' },
  { path: 'stores/:slug', component: Standings, title: 'Clasificación · PokeTabla' },
  { path: 'login', component: Login, title: 'Iniciar sesión · PokeTabla' },
  { path: 'admin', component: StoreAdmin, canActivate: [roleGuard('store')], title: 'Administrar tienda · PokeTabla' },
  { path: 'admin/:id', component: StoreAdmin, canActivate: [roleGuard('store')], title: 'Administrar tienda · PokeTabla' },
  { path: 'superadmin', component: SuperAdmin, canActivate: [roleGuard('owner')], title: 'Administración general · PokeTabla' },
  { path: 'superadmin/tienda/:id', component: Standings, canActivate: [roleGuard('owner')], title: 'Soporte · PokeTabla' },
  { path: 'super-admin', pathMatch: 'full', redirectTo: 'superadmin' },
  { path: '**', redirectTo: '' }
];

@Component({
  selector: 'pt-root',
  imports: [RouterLink, RouterOutlet, ButtonModule, ConfirmDialogModule, ToastModule],
  template: `
    <header class="site-header">
      <nav class="wrap row between" aria-label="Navegación principal">
        <a class="brand" routerLink="/" aria-label="PokeTabla: inicio"><span class="brand-mark" aria-hidden="true">✦</span> Poke<span>Tabla</span></a>
        <div class="row nav-links">
          <a pButton variant="text" routerLink="/">Tiendas</a>
          @if (api.currentUser(); as user) {
            <a pButton variant="text" [routerLink]="adminHome(user)">Mi panel</a>
            <button pButton type="button" outlined (click)="logout()">Cerrar sesión</button>
          } @else {
            <a pButton outlined routerLink="/login">Administración</a>
          }
        </div>
      </nav>
    </header>
    <main><router-outlet /></main>
    <p-toast position="bottom-right" />
    <p-confirmdialog [style]="{ width: 'min(92vw, 480px)' }">
      <ng-template #message let-confirmation><p>{{ confirmation.message }}</p></ng-template>
    </p-confirmdialog>
    <footer><div class="wrap row between"><strong>PokeTabla</strong><span>Plataforma independiente de torneos Pokémon TCG</span></div></footer>
  `,
  styles: `
    :host { min-height: 100dvh; display: flex; flex-direction: column; }
    main { flex: 1; }
    .site-header { background: var(--ink); color: white; border-bottom: 1px solid #ffffff24; }
    nav { min-height: 70px; padding-block: 10px; }
    .brand { text-decoration: none; color: white; font-size: 1.28rem; font-weight: 900; letter-spacing: -.04em; display: flex; align-items: center; }
    .brand > span:last-child { color: var(--gold); }
    .brand .brand-mark { display: grid; place-items: center; width: 33px; height: 33px; border-radius: 12px; margin-right: 10px; color: var(--ink); background: var(--gold); }
    .nav-links { gap: 4px; }
    .nav-links .p-button { color: #fff; border-color: #ffffff4d; }
    .nav-links .p-button-text { border-color: transparent; }
    .nav-links .p-button:hover { background: #ffffff19; }
    .brand:focus-visible, .nav-links .p-button:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
    footer { border-top: 1px solid var(--line); color: var(--muted); font-size: .82rem; padding: 22px 0; }
    footer strong { color: var(--ink); }
    @media (max-width: 560px) { .brand { min-height: 44px; } }
    @media (max-width: 520px) {
      nav { gap: 8px; }
      .nav-links .p-button { padding: 6px 10px; font-size: .83rem; min-height: 36px; }
    }
  `
})
export class App {
  readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly adminHome = adminHome;
  logout() { this.api.clear(); void this.router.navigateByUrl('/'); }
}
