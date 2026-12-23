import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { adminHome, Api, errorText } from './api';

@Component({
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, RouterLink],
  template: `
    <div class="wrap page login">
      <div><p class="eyebrow">Acceso privado</p><h1 class="page-title">Iniciar sesión</h1><p class="subtitle">Accede a tu panel de administración.</p></div>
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
