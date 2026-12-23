import { Routes } from '@angular/router';
import { roleGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./features/directory/directory').then((feature) => feature.Directory), title: 'Tiendas · PokeTabla' },
  { path: 'tienda/:id', loadComponent: () => import('./features/standings/standings').then((feature) => feature.Standings), title: 'Clasificación · PokeTabla' },
  { path: 'stores/:slug', loadComponent: () => import('./features/standings/standings').then((feature) => feature.Standings), title: 'Clasificación · PokeTabla' },
  { path: 'login', loadComponent: () => import('./features/auth/login').then((feature) => feature.Login), title: 'Iniciar sesión · PokeTabla' },
  { path: 'cambiar-contrasena', loadComponent: () => import('./features/auth/password-form').then((feature) => feature.PasswordForm),
    canActivate: [roleGuard('password')], title: 'Cambiar contraseña · PokeTabla' },
  { path: 'restablecer-contrasena', loadComponent: () => import('./features/auth/password-form').then((feature) => feature.PasswordForm),
    data: { reset: true }, title: 'Restablecer contraseña · PokeTabla' },
  { path: 'admin', loadComponent: () => import('./features/store-admin/store-admin').then((feature) => feature.StoreAdmin), canActivate: [roleGuard('store')], title: 'Administrar tienda · PokeTabla' },
  { path: 'admin/:id', loadComponent: () => import('./features/store-admin/store-admin').then((feature) => feature.StoreAdmin), canActivate: [roleGuard('store')], title: 'Administrar tienda · PokeTabla' },
  { path: 'superadmin', loadComponent: () => import('./features/super-admin/super-admin').then((feature) => feature.SuperAdmin), canActivate: [roleGuard('owner')], title: 'Administración general · PokeTabla' },
  { path: 'superadmin/tienda/:id', loadComponent: () => import('./features/standings/standings').then((feature) => feature.Standings), canActivate: [roleGuard('owner')], title: 'Soporte · PokeTabla' },
  { path: 'super-admin', pathMatch: 'full', redirectTo: 'superadmin' },
  { path: '**', redirectTo: '' }
];
