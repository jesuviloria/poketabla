import { Clipboard } from '@angular/cdk/clipboard';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { ApiService } from '../../core/api.service';
import { errorText } from '../../core/http-error';
import { Dashboard, ManagedStore, User } from '../../core/models';

const nonBlank: ValidatorFn = ({ value }) => value.trim() ? null : { required: true };
const maxPasswordBytes: ValidatorFn = ({ value }) => new TextEncoder().encode(value).length <= 72 ? null : { maxBytes: true };

@Component({
  imports: [FormsModule, ReactiveFormsModule, RouterLink, ButtonModule, CardModule, DialogModule, InputTextModule,
    PasswordModule, SelectModule, TableModule, TagModule, ToastModule, ToggleSwitchModule],
  templateUrl: './super-admin.html',
  styles: `.stats { display: grid; gap: 12px; grid-template-columns: repeat(4, minmax(0, 1fr)); } .stats strong { display: block; font-size: 2rem; } .stats span { color: var(--muted); font-weight: 650; } @media (max-width: 700px) { .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }`
})
export class SuperAdmin {
  private readonly api = inject(ApiService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private readonly clipboard = inject(Clipboard);
  private readonly destroyRef = inject(DestroyRef);
  private readonly forms = inject(FormBuilder).nonNullable;
  readonly dashboard = signal<Dashboard | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly storeError = signal('');
  readonly userError = signal('');
  readonly editingStoreId = signal<string | undefined>(undefined);
  readonly storeOpen = signal(false);
  readonly userOpen = signal(false);
  readonly resetUser = signal<User | null>(null);
  readonly dialogStyle = { width: 'min(92vw, 480px)' };
  readonly storeFields = this.forms.group({ name: ['', nonBlank], city: ['', nonBlank], active: true });
  readonly userFields = this.forms.group({
    name: ['', nonBlank],
    email: ['', [Validators.required, Validators.email, Validators.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)]],
    storeId: ['', Validators.required],
    password: ['', [Validators.required, Validators.minLength(8), maxPasswordBytes]]
  });
  newPassword = '';

  constructor() { void this.run(() => this.load()); }

  private async load() { this.dashboard.set(await this.api.request<Dashboard>('GET', '/superadmin/dashboard')); }

  storeName(id?: string) { return this.dashboard()?.stores.find((store) => store.id === id)?.name ?? 'Tienda'; }

  editStore(entry?: ManagedStore) {
    this.storeError.set('');
    this.editingStoreId.set(entry?.id);
    this.storeFields.reset(entry ? { name: entry.name, city: entry.city, active: entry.active } : undefined);
    this.storeOpen.set(true);
  }

  saveStore() {
    if (this.storeFields.invalid) return;
    void this.run(async () => {
      this.storeError.set('');
      const id = this.editingStoreId();
      try { await this.api.request('PUT', '/superadmin/stores', { id, ...this.storeFields.getRawValue() }); }
      catch (error) { this.storeError.set(errorText(error)); return; }
      this.storeOpen.set(false);
      this.notify(id ? 'Tienda actualizada.' : 'Tienda creada.');
      await this.load();
    });
  }

  regenerate(entry: ManagedStore) {
    this.confirm('Regenerar código', 'El código anterior de ' + entry.name + ' dejará de funcionar.', 'Regenerar',
      async () => {
        const { code } = await this.api.request<{ code: string }>('POST', '/admin/stores/' + entry.id + '/code');
        if (this.destroyRef.destroyed) return;
        this.dashboard.update((data) => data && ({
          ...data, stores: data.stores.map((store) => store.id === entry.id ? { ...store, code } : store)
        }));
        this.messages.clear('store-code');
        this.messages.add({ key: 'store-code', severity: 'success', summary: 'Nuevo código generado.', data: code, life: 8000 });
      }, (error) => this.notify(errorText(error), 'error'));
  }

  async copyCode(code: string) {
    this.messages.clear('store-code');
    let copied = true;
    try { await navigator.clipboard.writeText(code); }
    catch { copied = this.clipboard.copy(code); }
    this.notify(copied ? 'Código copiado.' : 'No se pudo copiar el código. Selecciónalo y cópialo manualmente.',
      copied ? 'success' : 'error');
  }

  openUser() {
    this.userError.set('');
    this.userFields.reset();
    this.userOpen.set(true);
  }

  addUser() {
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
      this.userOpen.set(false);
      this.notify('Administrador de tienda creado.');
      await this.load();
    });
  }

  toggle(entry: User) { this.updateUser(entry, { active: !entry.active }, 'Estado de la cuenta actualizado.'); }

  startReset(entry?: User) {
    if (entry) this.error.set('');
    this.newPassword = '';
    this.resetUser.set(entry ?? null);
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

  remove(entry: User) {
    this.confirm('Eliminar administrador', 'Se eliminará la cuenta de ' + entry.email + '. Los torneos permanecen intactos.', 'Eliminar',
      async () => {
        await this.api.request('DELETE', '/superadmin/users/' + entry.id);
        const email = this.userFields.controls.email;
        if (email.hasError('duplicate') && email.value.trim().toLowerCase() === entry.email.trim().toLowerCase()) {
          email.updateValueAndValidity();
        }
        await this.load();
        this.notify('Cuenta eliminada.');
      });
  }

  private confirm(header: string, message: string, label: string, action: () => Promise<void>, onError?: (error: unknown) => void) {
    this.confirmation.confirm({
      header, message, acceptButtonProps: { label },
      rejectButtonProps: { label: 'Cancelar', outlined: true, severity: 'secondary' },
      accept: () => { if (!this.destroyRef.destroyed) void this.run(action, onError); }
    });
  }

  private notify(summary: string, severity: 'success' | 'error' = 'success') {
    if (!this.destroyRef.destroyed) this.messages.add({ severity, summary, life: 4000 });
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
