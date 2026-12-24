import { Location } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { PasswordModule } from 'primeng/password';
import { ApiService } from '../../core/api.service';
import { adminHome, AuthService } from '../../core/auth.service';
import { errorText } from '../../core/http-error';

@Component({
  imports: [FormsModule, RouterLink, ButtonModule, CardModule, PasswordModule],
  template: `
    <div class="wrap page password-page">
      <div><p class="eyebrow">Seguridad de la cuenta</p>
        <h1 class="page-title">{{ reset ? 'Restablecer contraseña' : 'Cambiar contraseña' }}</h1>
        @if (!reset && auth.currentUser()?.mustChangePassword) {
          <p class="subtitle">Elige tu propia contraseña antes de acceder al panel de tu tienda.</p>
        }
      </div>
      <p-card>
        @if (completed()) {
          <div class="stack">
            <p class="status" role="status">Contraseña restablecida. Ya puedes iniciar sesión con la nueva contraseña.</p>
            <a pButton routerLink="/login">Iniciar sesión</a>
          </div>
        } @else if (reset && !token) {
          <div class="stack">
            <p class="error" role="alert">El enlace de recuperación no es válido. Solicita uno nuevo desde el inicio de sesión.</p>
            <a pButton routerLink="/login">Volver a iniciar sesión</a>
          </div>
        } @else {
          <form class="stack" #form="ngForm" (ngSubmit)="submit()">
            @if (!reset) {
              <div class="field">
                <label for="current-password">Contraseña actual</label>
                <p-password inputId="current-password" name="currentPassword" [(ngModel)]="currentPassword"
                  autocomplete="current-password" [fluid]="true" [feedback]="false" [toggleMask]="true" required />
              </div>
            }
            <div class="field">
              <label for="new-password">Nueva contraseña</label>
              <p-password inputId="new-password" name="newPassword" [(ngModel)]="newPassword" [minlength]="8"
                autocomplete="new-password" [fluid]="true" [feedback]="false" [toggleMask]="true" required />
              <small>Usa entre 8 caracteres y 72 bytes.</small>
            </div>
            <div class="field">
              <label for="confirm-password">Confirmar nueva contraseña</label>
              <p-password inputId="confirm-password" name="confirmPassword" [(ngModel)]="confirmPassword"
                autocomplete="new-password" [fluid]="true" [feedback]="false" [toggleMask]="true" required />
            </div>
            @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
            <p-button type="submit" label="Guardar contraseña" [loading]="busy()" [disabled]="!form.valid" [fluid]="true" />
          </form>
        }
      </p-card>
      @if (!reset && !auth.currentUser()?.mustChangePassword && auth.currentUser(); as user) {
        <a pButton variant="text" [routerLink]="adminHome(user)">← Volver al panel</a>
      }
    </div>
  `,
  styles: `.password-page { max-width: 480px; }`
})
export class PasswordForm {
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly adminHome = adminHome;
  readonly reset = this.route.snapshot.data['reset'] === true;
  readonly token = this.reset ? this.route.snapshot.queryParamMap.get('token') : null;
  readonly busy = signal(false);
  readonly completed = signal(false);
  readonly error = signal('');
  currentPassword = '';
  newPassword = '';
  confirmPassword = '';

  constructor() {
    if (this.token) this.location.replaceState('/restablecer-contrasena');
  }

  async submit() {
    if (this.busy() || (this.reset && !this.token)) return;
    this.error.set('');
    if (this.newPassword !== this.confirmPassword) {
      this.error.set('Las contraseñas nuevas no coinciden.');
      return;
    }
    this.busy.set(true);
    try {
      if (this.reset) {
        await this.api.request('POST', '/reset-password', { token: this.token, newPassword: this.newPassword });
        this.completed.set(true);
        await this.router.navigate(['/login'], { queryParams: { motivo: 'contrasena-restablecida' }, replaceUrl: true });
      } else {
        const user = await this.auth.changePassword(this.currentPassword, this.newPassword);
        await this.router.navigateByUrl(adminHome(user), { replaceUrl: true });
      }
      this.currentPassword = this.newPassword = this.confirmPassword = '';
    } catch (error) { this.error.set(errorText(error)); }
    finally { this.busy.set(false); }
  }
}
