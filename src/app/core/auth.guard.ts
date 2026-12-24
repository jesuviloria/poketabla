import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, passwordChangePath } from './auth.service';

export const roleGuard = (scope: 'store' | 'owner' | 'password'): CanActivateFn => async (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const login = (motivo: string) => router.createUrlTree(['/login'], { queryParams: { motivo } });
  if (!auth.currentUser()) return login('acceso');

  try {
    const user = await auth.checkSession();
    if (scope === 'password') return true;
    if (user.mustChangePassword) return router.createUrlTree([passwordChangePath]);
    if (user.role === 'STORE_ADMIN') {
      const id = route.paramMap.get('id');
      const aviso = scope === 'owner' ? 'superadmin' : id && id !== user.storeId ? 'tienda' : null;
      if (aviso) return router.createUrlTree(['/admin'], { queryParams: { aviso } });
    }
    return true;
  } catch (error) {
    if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
      auth.clear();
      return login(error.status === 401 ? 'sesion' : 'tienda-inactiva');
    }
    return login('verificacion');
  }
};
