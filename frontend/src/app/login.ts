import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { adminHome, Api, errorText } from './api';

@Component({
  imports: [FormsModule, ButtonModule, CardModule, InputTextModule, PasswordModule, RouterLink],
  template: `
    <div class="wrap page login">
      <div><p class="eyebrow">Acceso privado</p><h1 class="page-title">Iniciar sesión</h1><p class="subtitle">Accede a tu panel de administración.</p></div>
      <p-card>
        <form class="stack" #form="ngForm" (ngSubmit)="submit()">
          <div class="field">
            <label for="login-email">Correo electrónico</label>
            <input pInputText id="login-email" type="email" email name="email" [(ngModel)]="email" required autocomplete="username" />
          </div>
          <div class="field">
            <label for="login-password">Contraseña</label>
            <p-password inputId="login-password" name="password" [(ngModel)]="password" required
              [feedback]="false" [fluid]="true" autocomplete="current-password" />
          </div>
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <p-button type="submit" [label]="busy() ? 'Ingresando…' : 'Entrar al panel'" icon="pi pi-sign-in"
            [loading]="busy()" [disabled]="!form.valid" [fluid]="true" />
        </form>
      </p-card>
      @if (demo()) {
        <p-card><aside class="stack">
          <div><h2>Cuentas de prueba</h2><p class="subtitle">Rellena el formulario para probar cualquiera de los dos roles.</p></div>
          <div class="row"><p-button label="Superadministrador" [outlined]="true" (onClick)="fill(true)" />
          <p-button label="Administrador de tienda" [outlined]="true" (onClick)="fill(false)" /></div>
        </aside></p-card>
      }
      <a pButton variant="text" routerLink="/">← Volver a tiendas</a>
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
