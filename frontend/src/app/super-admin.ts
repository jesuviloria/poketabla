import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api, Dashboard, errorText, ManagedStore, User } from './api';
import { Confirm } from './confirm';

@Component({
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, MatSlideToggleModule, RouterLink],
  template: `
    <div class="wrap page">
      <div><p class="eyebrow">Superadministración</p><h1 class="page-title">Panel general</h1>
        <p class="subtitle">Gestiona tiendas, cuentas de administración y solicitudes de soporte.</p></div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (notice()) { <p class="status" role="status">{{ notice() }}</p> }
      @if (dashboard(); as data) {
        <div class="stats">
          <div class="panel"><span>Tiendas</span><strong>{{ data.stats.stores }}</strong></div>
          <div class="panel"><span>Torneos activos</span><strong>{{ data.stats.tournaments }}</strong></div>
          <div class="panel"><span>Jugadores</span><strong>{{ data.stats.players }}</strong></div>
          <div class="panel"><span>Cargas totales</span><strong>{{ data.stats.uploads }}</strong></div>
        </div>
        <section class="panel stack">
          <h2>Tiendas</h2>
          <form #storeForm="ngForm" (ngSubmit)="saveStore()">
            <div class="form-grid">
              <mat-form-field appearance="outline"><mat-label>Nombre de la tienda</mat-label>
                <input matInput name="storeName" [(ngModel)]="store.name" maxlength="120" required />
              </mat-form-field>
              <mat-form-field appearance="outline"><mat-label>Ciudad</mat-label>
                <input matInput name="city" [(ngModel)]="store.city" maxlength="120" required />
              </mat-form-field>
            </div>
            <div class="row">
              <mat-slide-toggle name="storeActive" [(ngModel)]="store.active">Tienda activa</mat-slide-toggle>
              <button mat-flat-button [disabled]="busy() || !storeForm.valid">{{ store.id ? 'Guardar tienda' : 'Crear tienda' }}</button>
              @if (store.id) { <button mat-button type="button" (click)="editStore()">Cancelar edición</button> }
            </div>
          </form>
          @for (entry of data.stores; track entry.id) {
            <article class="list-row">
              <div class="row between">
                <div><strong>{{ entry.name }}</strong><p class="subtitle">{{ entry.city }}</p></div>
                <div class="row"><span class="tag" [class.off]="!entry.active">{{ entry.active ? 'Activa' : 'Inactiva' }}</span>
                  <code aria-label="Código de acceso">{{ entry.code }}</code></div>
              </div>
              <div class="row">
                <button mat-button (click)="editStore(entry)" [disabled]="busy()">Editar</button>
                <button mat-button (click)="regenerate(entry)" [disabled]="busy()">Regenerar código</button>
                <a mat-button [routerLink]="['/admin', entry.id]">Administrar</a>
                <a mat-stroked-button [routerLink]="['/superadmin/tienda', entry.id]">Ver tablas (Soporte)</a>
              </div>
            </article>
          } @empty { <p class="empty">No hay tiendas registradas. Crea la primera para empezar.</p> }
        </section>
        <section class="panel stack">
          <h2>Administradores de tienda</h2>
          @if (data.stores.length) {
            <form #userForm="ngForm" (ngSubmit)="addUser()">
              <div class="form-grid">
                <mat-form-field appearance="outline"><mat-label>Nombre</mat-label>
                  <input matInput name="userName" [(ngModel)]="user.name" maxlength="120" required />
                </mat-form-field>
                <mat-form-field appearance="outline"><mat-label>Correo electrónico</mat-label>
                  <input matInput name="email" [(ngModel)]="user.email" type="email" email maxlength="254" required />
                </mat-form-field>
                <mat-form-field appearance="outline"><mat-label>Tienda</mat-label>
                  <mat-select name="storeId" [(ngModel)]="user.storeId" required>
                    @for (entry of data.stores; track entry.id) { <mat-option [value]="entry.id">{{ entry.name }}</mat-option> }
                  </mat-select>
                </mat-form-field>
                <mat-form-field appearance="outline"><mat-label>Contraseña inicial</mat-label>
                  <input matInput type="password" name="password" [(ngModel)]="user.password" minlength="8" maxlength="72" autocomplete="new-password" required />
                  <mat-hint>Mínimo 8 caracteres</mat-hint>
                </mat-form-field>
              </div>
              <button mat-flat-button [disabled]="busy() || !userForm.valid">Crear administrador</button>
            </form>
          } @else { <p class="empty">Crea una tienda para asignarle un administrador.</p> }
          @for (entry of data.users; track entry.id) {
            <article class="list-row">
              <div class="row between">
                <div><strong>{{ entry.name }}</strong><p class="subtitle">{{ entry.email }} · {{ storeName(entry.storeId) }}</p></div>
                <span class="tag" [class.off]="!entry.active">{{ entry.active ? 'Activo' : 'Inactivo' }}</span>
              </div>
              <div class="row">
                <button mat-button (click)="toggle(entry)" [disabled]="busy()">{{ entry.active ? 'Desactivar' : 'Activar' }}</button>
                <button mat-button (click)="startReset(entry)" [disabled]="busy()">Restablecer contraseña</button>
                <button mat-button (click)="remove(entry)" [disabled]="busy()">Eliminar</button>
              </div>
              @if (resetId() === entry.id) {
                <form class="row" #resetForm="ngForm" (ngSubmit)="reset(entry)">
                  <mat-form-field appearance="outline"><mat-label>Nueva contraseña</mat-label>
                    <input matInput name="newPassword" type="password" [(ngModel)]="newPassword" minlength="8" maxlength="72" autocomplete="new-password" required />
                  </mat-form-field>
                  <button mat-flat-button [disabled]="busy() || !resetForm.valid">Guardar contraseña</button>
                  <button mat-button type="button" (click)="startReset()">Cancelar</button>
                </form>
              }
            </article>
          } @empty { <p class="empty">Todavía no hay administradores de tienda.</p> }
        </section>
      } @else if (!error()) { <p role="status">Cargando el panel general…</p> }
    </div>
  `,
  styles: `
    .stats { display: grid; gap: 12px; grid-template-columns: repeat(4, 1fr); }
    .stats span { color: var(--muted); font-weight: 650; }
    .stats strong { display: block; font-size: 2.1rem; }
    .list-row .subtitle { margin-top: 3px; overflow-wrap: anywhere; }
    .list-row > .row + .row { margin-top: 8px; }
    @media (max-width: 700px) { .stats { grid-template-columns: repeat(2, 1fr); } }
  `
})
export class SuperAdmin {
  private readonly api = inject(Api);
  private readonly dialog = inject(MatDialog);
  readonly dashboard = signal<Dashboard | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly resetId = signal('');
  newPassword = '';
  store: { id?: string; name: string; city: string; active: boolean } = { name: '', city: '', active: true };
  user = { name: '', email: '', storeId: '', password: '' };

  constructor() { void this.run(() => this.load()); }

  private async load() { this.dashboard.set(await this.api.request<Dashboard>('GET', '/superadmin/dashboard')); }

  storeName(id?: string) { return this.dashboard()?.stores.find((store) => store.id === id)?.name ?? 'Tienda'; }

  editStore(entry?: ManagedStore) {
    this.store = entry ? { id: entry.id, name: entry.name, city: entry.city, active: entry.active }
      : { name: '', city: '', active: true };
  }

  saveStore() {
    void this.run(async () => {
      await this.api.request('PUT', '/superadmin/stores', this.store);
      this.editStore();
      await this.load();
      this.notice.set('Tienda guardada.');
    });
  }

  async regenerate(entry: ManagedStore) {
    if (await this.confirm('Regenerar código', 'El código anterior de ' + entry.name + ' dejará de funcionar.', 'Regenerar')) {
      await this.run(async () => {
        await this.api.request('POST', '/admin/stores/' + entry.id + '/code');
        await this.load();
        this.notice.set('Nuevo código generado.');
      });
    }
  }

  addUser() {
    void this.run(async () => {
      await this.api.request('POST', '/superadmin/users', this.user);
      this.user = { name: '', email: '', storeId: '', password: '' };
      await this.load();
      this.notice.set('Administrador de tienda creado.');
    });
  }

  toggle(entry: User) { this.updateUser(entry, { active: !entry.active }, 'Estado de la cuenta actualizado.'); }

  startReset(entry?: User) {
    this.newPassword = '';
    this.resetId.set(entry?.id ?? '');
  }

  reset(entry: User) { this.updateUser(entry, { password: this.newPassword }, 'Contraseña actualizada.'); }

  private updateUser(entry: User, changes: { password?: string; active?: boolean }, notice: string) {
    void this.run(async () => {
      await this.api.request('PATCH', '/superadmin/users/' + entry.id, changes);
      this.startReset();
      await this.load();
      this.notice.set(notice);
    });
  }

  async remove(entry: User) {
    if (await this.confirm('Eliminar administrador', 'Se eliminará la cuenta de ' + entry.email + '. Los torneos permanecen intactos.', 'Eliminar')) {
      await this.run(async () => {
        await this.api.request('DELETE', '/superadmin/users/' + entry.id);
        await this.load();
        this.notice.set('Cuenta eliminada.');
      });
    }
  }

  private confirm(title: string, message: string, action: string) {
    return firstValueFrom(this.dialog.open(Confirm, { data: { title, message, action } }).afterClosed());
  }

  private async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try { await action(); }
    catch (error) { this.error.set(errorText(error)); }
    finally { this.busy.set(false); }
  }
}
