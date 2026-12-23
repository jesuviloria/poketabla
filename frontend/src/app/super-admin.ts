import { Clipboard } from '@angular/cdk/clipboard';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, FormGroupDirective, FormsModule, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api, Dashboard, errorText, ManagedStore, User } from './api';
import { Confirm } from './confirm';

const nonBlank: ValidatorFn = ({ value }) => value.trim() ? null : { required: true };
const maxPasswordBytes: ValidatorFn = ({ value }) => new TextEncoder().encode(value).length <= 72 ? null : { maxBytes: true };

@Component({
  imports: [FormsModule, ReactiveFormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, MatSlideToggleModule, MatSnackBarModule, MatTooltipModule, RouterLink],
  template: `
    <div class="wrap page">
      <div><p class="eyebrow">Superadministración</p><h1 class="page-title">Panel general</h1>
        <p class="subtitle">Gestiona tiendas, cuentas de administración y solicitudes de soporte.</p></div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (dashboard(); as data) {
        <div class="stats">
          <div class="panel"><span>Tiendas</span><strong>{{ data.stats.stores }}</strong></div>
          <div class="panel"><span>Torneos activos</span><strong>{{ data.stats.tournaments }}</strong></div>
          <div class="panel"><span>Jugadores</span><strong>{{ data.stats.players }}</strong></div>
          <div class="panel"><span>Cargas totales</span><strong>{{ data.stats.uploads }}</strong></div>
        </div>
        <section class="panel stack" #storeCard>
          <h2>Tiendas</h2>
          <form class="stack" #storeForm="ngForm" [formGroup]="storeFields" (ngSubmit)="saveStore(storeForm)">
            @if (storeError()) { <p class="error" role="alert">{{ storeError() }}</p> }
            <div class="form-grid">
              <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>Nombre de la tienda</mat-label>
                <input #storeNameInput matInput name="storeName" formControlName="name" maxlength="120" required />
                <mat-error>Escribe el nombre de la tienda.</mat-error>
              </mat-form-field>
              <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>Ciudad</mat-label>
                <input matInput name="city" formControlName="city" maxlength="120" required />
                <mat-error>Escribe la ciudad.</mat-error>
              </mat-form-field>
            </div>
            <div class="row">
              <mat-slide-toggle formControlName="active">Tienda activa</mat-slide-toggle>
              <button mat-flat-button [disabled]="busy() || storeFields.invalid">{{ editingStoreId() ? 'Guardar tienda' : 'Crear tienda' }}</button>
              @if (editingStoreId()) { <button mat-button type="button" (click)="resetStoreForm(storeForm)" [disabled]="busy()">Cancelar edición</button> }
            </div>
          </form>
          @for (entry of data.stores; track entry.id) {
            <article class="list-row">
              <div class="row between">
                <div><strong>{{ entry.name }}</strong><p class="subtitle">{{ entry.city }}</p></div>
                <div class="row"><span class="tag" [class.off]="!entry.active">{{ entry.active ? 'Activa' : 'Inactiva' }}</span>
                  <code aria-label="Código de acceso">{{ entry.code }}</code>
                  <button mat-icon-button aria-label="Copiar código de acceso de {{ entry.name }}" matTooltip="Copiar código de acceso" (click)="copyCode(entry.code)">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
                      <rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
                    </svg>
                  </button>
                </div>
              </div>
              <div class="row">
                <button mat-button (click)="editStore(entry, storeForm)" [disabled]="busy()">Editar</button>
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
            <form class="stack" #userForm="ngForm" [formGroup]="userFields" (ngSubmit)="addUser(userForm)">
              @if (userError()) { <p class="error" role="alert">{{ userError() }}</p> }
              <div class="form-grid">
                <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>Nombre</mat-label>
                  <input matInput name="userName" formControlName="name" maxlength="120" required />
                  <mat-error>Escribe el nombre del administrador.</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>Correo electrónico</mat-label>
                  <input matInput name="email" formControlName="email" type="email" maxlength="254" required />
                  <mat-error>
                    @if (userFields.controls.email.hasError('duplicate')) { Ese correo ya está registrado. }
                    @else { Ingresa un correo electrónico válido. }
                  </mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>Tienda</mat-label>
                  <mat-select formControlName="storeId" required>
                    @for (entry of data.stores; track entry.id) { <mat-option [value]="entry.id">{{ entry.name }}</mat-option> }
                  </mat-select>
                  <mat-error>Selecciona una tienda.</mat-error>
                </mat-form-field>
                <mat-form-field appearance="outline" subscriptSizing="dynamic"><mat-label>Contraseña inicial</mat-label>
                  <input matInput type="password" name="password" formControlName="password" minlength="8" autocomplete="new-password" required />
                  <mat-hint>Mínimo 8 caracteres, máximo 72 bytes</mat-hint>
                  <mat-error>
                    @if (userFields.controls.password.hasError('maxBytes')) { Usa como máximo 72 bytes (algunos caracteres ocupan más de uno). }
                    @else { Usa al menos 8 caracteres. }
                  </mat-error>
                </mat-form-field>
              </div>
              <div class="row"><button mat-flat-button [disabled]="busy() || userFields.invalid">Crear administrador</button></div>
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
    .form-grid { align-items: start; row-gap: 12px; }
    .list-row .subtitle { margin-top: 3px; overflow-wrap: anywhere; }
    .list-row > .row + .row { margin-top: 8px; }
    @media (max-width: 700px) { .stats { grid-template-columns: repeat(2, 1fr); } }
  `
})
export class SuperAdmin {
  private readonly api = inject(Api);
  private readonly dialog = inject(MatDialog);
  private readonly clipboard = inject(Clipboard);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly forms = inject(FormBuilder).nonNullable;
  private readonly storeCard = viewChild<ElementRef<HTMLElement>>('storeCard');
  private readonly storeNameInput = viewChild<ElementRef<HTMLInputElement>>('storeNameInput');
  readonly dashboard = signal<Dashboard | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly storeError = signal('');
  readonly userError = signal('');
  readonly editingStoreId = signal<string | undefined>(undefined);
  readonly resetId = signal('');
  readonly storeFields = this.forms.group({ name: ['', nonBlank], city: ['', nonBlank], active: true });
  readonly userFields = this.forms.group({
    name: ['', nonBlank],
    email: ['', [Validators.required, Validators.email, Validators.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)]],
    storeId: ['', Validators.required],
    password: ['', [Validators.required, Validators.minLength(8), maxPasswordBytes]]
  });
  newPassword = '';

  constructor() {
    this.destroyRef.onDestroy(() => this.snackBar.dismiss());
    void this.run(() => this.load());
  }

  private async load() { this.dashboard.set(await this.api.request<Dashboard>('GET', '/superadmin/dashboard')); }

  storeName(id?: string) { return this.dashboard()?.stores.find((store) => store.id === id)?.name ?? 'Tienda'; }

  editStore(entry: ManagedStore, form: FormGroupDirective) {
    this.storeError.set('');
    this.editingStoreId.set(entry.id);
    form.resetForm({ name: entry.name, city: entry.city, active: entry.active });
    this.storeCard()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.storeNameInput()?.nativeElement.focus({ preventScroll: true });
  }

  resetStoreForm(form: FormGroupDirective) {
    this.storeError.set('');
    this.editingStoreId.set(undefined);
    form.resetForm();
  }

  saveStore(form: FormGroupDirective) {
    if (this.storeFields.invalid) return;
    void this.run(async () => {
      this.storeError.set('');
      const id = this.editingStoreId();
      try { await this.api.request('PUT', '/superadmin/stores', { id, ...this.storeFields.getRawValue() }); }
      catch (error) { this.storeError.set(errorText(error)); return; }
      this.resetStoreForm(form);
      this.notify(id ? 'Tienda actualizada.' : 'Tienda creada.');
      await this.load();
    });
  }

  async regenerate(entry: ManagedStore) {
    if (await this.confirm('Regenerar código', 'El código anterior de ' + entry.name + ' dejará de funcionar.', 'Regenerar')) {
      await this.run(async () => {
        const { code } = await this.api.request<{ code: string }>('POST', '/admin/stores/' + entry.id + '/code');
        if (this.destroyRef.destroyed) return;
        this.dashboard.update((data) => data && ({
          ...data, stores: data.stores.map((store) => store.id === entry.id ? { ...store, code } : store)
        }));
        this.snackBar.open('Nuevo código generado.', 'Copiar', { duration: 8000 }).onAction()
          .subscribe(() => void this.copyCode(code));
      }, (error) => this.notify(errorText(error)));
    }
  }

  async copyCode(code: string) {
    let copied = true;
    try { await navigator.clipboard.writeText(code); }
    catch { copied = this.clipboard.copy(code); }
    this.notify(copied ? 'Código copiado.' : 'No se pudo copiar el código. Selecciónalo y cópialo manualmente.');
  }

  addUser(form: FormGroupDirective) {
    if (this.userFields.invalid) return;
    void this.run(async () => {
      this.userError.set('');
      const account = this.userFields.getRawValue();
      const email = this.userFields.controls.email;
      try { await this.api.request('POST', '/superadmin/users', account); }
      catch (error) {
        if (error instanceof HttpErrorResponse && error.status === 409) {
          if (email.value.trim().toLowerCase() === account.email.trim().toLowerCase()) {
            email.setErrors({ ...email.errors, duplicate: true });
          }
        } else { this.userError.set(errorText(error)); }
        return;
      }
      form.resetForm();
      this.notify('Administrador de tienda creado.');
      await this.load();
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
      this.notify(notice);
    });
  }

  async remove(entry: User) {
    if (await this.confirm('Eliminar administrador', 'Se eliminará la cuenta de ' + entry.email + '. Los torneos permanecen intactos.', 'Eliminar')) {
      await this.run(async () => {
        await this.api.request('DELETE', '/superadmin/users/' + entry.id);
        const email = this.userFields.controls.email;
        if (email.hasError('duplicate') && email.value.trim().toLowerCase() === entry.email.trim().toLowerCase()) {
          email.updateValueAndValidity();
        }
        await this.load();
        this.notify('Cuenta eliminada.');
      });
    }
  }

  private confirm(title: string, message: string, action: string) {
    return firstValueFrom(this.dialog.open(Confirm, { data: { title, message, action } }).afterClosed());
  }

  private notify(message: string) {
    if (!this.destroyRef.destroyed) this.snackBar.open(message, '', { duration: 4000 });
  }

  private async run(action: () => Promise<void>, onError = (error: unknown) => this.error.set(errorText(error))) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try { await action(); }
    catch (error) { onError(error); }
    finally { this.busy.set(false); }
  }
}
