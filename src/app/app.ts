import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { adminHome, AuthService } from './core/auth.service';
import { ThemeService } from './core/theme.service';

@Component({
  selector: 'pt-root',
  imports: [RouterLink, RouterOutlet, ButtonModule, ConfirmDialogModule, ToastModule],
  template: `
    <header class="site-header">
      <nav class="wrap row between" aria-label="Navegación principal">
        <a class="brand" routerLink="/" aria-label="PokeTabla: inicio"><span class="brand-mark" aria-hidden="true">✦</span> Poke<span>Tabla</span></a>
        <div class="row nav-links">
          @if (auth.currentUser(); as user) {
            <a pButton variant="text" [routerLink]="adminHome(user)">Mi panel</a>
            <button pButton type="button" outlined (click)="logout()">Cerrar sesión</button>
          } @else {
            <a pButton variant="text" routerLink="/">Tiendas</a>
            <a pButton outlined routerLink="/login">Iniciar sesión</a>
          }
          <button pButton type="button" variant="text" class="theme-toggle" aria-label="Cambiar modo oscuro"
            [attr.aria-pressed]="theme.dark()" (click)="theme.toggle()">
            <i [class]="theme.dark() ? 'pi pi-sun' : 'pi pi-moon'" aria-hidden="true"></i>
          </button>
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
    .site-header { background: var(--brand-navy); color: white; border-bottom: 1px solid #ffffff24; }
    nav { min-height: 70px; padding-block: 10px; }
    .brand { text-decoration: none; color: white; font-size: 1.28rem; font-weight: 900; letter-spacing: -.04em; display: flex; align-items: center; }
    .brand > span:last-child { color: var(--gold); }
    .brand .brand-mark { display: grid; place-items: center; width: 33px; height: 33px; border-radius: 12px; margin-right: 10px; color: var(--brand-navy); background: var(--gold); }
    .nav-links { gap: 4px; }
    .nav-links .p-button { color: #fff; border-color: #ffffff4d; }
    .nav-links .p-button-text { border-color: transparent; }
    .nav-links .p-button:hover { background: #ffffff19; }
    .nav-links .theme-toggle { width: 44px; min-height: 44px; justify-content: center; }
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
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);
  readonly adminHome = adminHome;
  async logout() {
    try { await this.auth.logout(); }
    catch {
      this.messages.add({ severity: 'error', summary: 'No se pudo cerrar la sesión. Inténtalo de nuevo.' });
      return;
    }
    await this.router.navigateByUrl('/');
  }
}
