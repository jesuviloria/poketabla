import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { adminHome, Api, errorText } from './api';

const notices = new Map([
  ['acceso', 'Inicia sesión para acceder a esta sección.'],
  ['sesion', 'Tu sesión ha caducado. Inicia sesión de nuevo para continuar.'],
  ['tienda-inactiva', 'La tienda no está activa. No puedes acceder a su panel.'],
  ['verificacion', 'No pudimos verificar tu sesión. Vuelve a intentar abrir tu panel.']
]);

@Component({
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, RouterLink],
  template: `
    <div class="wrap page login">
      <div><p class="eyebrow">Acceso privado</p><h1 class="page-title">Iniciar sesión</h1><p class="subtitle">Accede a tu panel de administración.</p></div>
      @if (notice(); as message) { <p class="status" role="status">{{ message }}</p> }
      <form class="panel stack" #form="ngForm" (ngSubmit)="submit()">
        <mat-form-field appearance="outline">
          <mat-label>Correo electrónico</mat-label>
          <input matInput type="email" email name="email" [(ngModel)]="email" required autocomplete="username" />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Contraseña</mat-label>
          <input matInput type="password" name="password" [(ngModel)]="password" required autocomplete="current-password" />
        </mat-form-field>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <button mat-flat-button [disabled]="!form.valid || busy()">{{ busy() ? 'Ingresando…' : 'Entrar al panel' }}</button>
      </form>
      @if (demo()) {
        <aside class="panel stack">
          <div><h2>Cuentas de prueba</h2><p class="subtitle">Rellena el formulario para probar cualquiera de los dos roles.</p></div>
          <div class="row"><button mat-stroked-button (click)="fill(true)">Superadministrador</button>
          <button mat-stroked-button (click)="fill(false)">Administrador de tienda</button></div>
        </aside>
      }
      <a mat-button routerLink="/">← Volver a tiendas</a>
    </div>
  `,
  styles: `.login { max-width: 480px; }`
})
export class Login {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly notice = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((params) => notices.get(params.get('motivo') ?? ''))));
  readonly busy = signal(false);
  readonly error = signal('');
  readonly demo = signal(false);
  email = '';
  password = '';

  constructor() {
    void this.api.request<{ demo: boolean }>('GET', '/config').then((config) => this.demo.set(config.demo), () => {});
  }

  fill(owner: boolean) {
    this.email = owner ? 'superadmin@poketabla.com' : 'admin@pokecenter.com';
    this.password = owner ? 'Admin123!' : 'Tienda123!';
    this.error.set('');
  }

  async submit() {
    if (this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    try { await this.router.navigateByUrl(adminHome(await this.api.login(this.email, this.password))); }
    catch (error) { this.error.set(errorText(error)); }
    finally { this.busy.set(false); }
  }
}
