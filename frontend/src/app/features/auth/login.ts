import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { map } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { adminHome, AuthService } from '../../core/auth.service';
import { errorText } from '../../core/http-error';

const notices = new Map([
  ['acceso', 'Inicia sesión para acceder a esta sección.'],
  ['sesion', 'Tu sesión ha caducado. Inicia sesión de nuevo para continuar.'],
  ['tienda-inactiva', 'La tienda no está activa. No puedes acceder a su panel.'],
  ['verificacion', 'No pudimos verificar tu sesión. Vuelve a intentar abrir tu panel.']
]);

@Component({
  imports: [FormsModule, ButtonModule, CardModule, InputTextModule, PasswordModule, RouterLink],
  template: `
    <div class="wrap page login">
      <div><p class="eyebrow">Acceso privado</p><h1 class="page-title">Iniciar sesión</h1><p class="subtitle">Accede a tu panel de administración.</p></div>
      @if (notice(); as message) { <p class="status" role="status">{{ message }}</p> }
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
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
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
    try { await this.router.navigateByUrl(adminHome(await this.auth.login(this.email, this.password))); }
    catch (error) { this.error.set(errorText(error)); }
    finally { this.busy.set(false); }
  }
}
