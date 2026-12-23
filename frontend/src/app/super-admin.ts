import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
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
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { Api, Dashboard, errorText, ManagedStore, User } from './api';

@Component({
  imports: [FormsModule, RouterLink, ButtonModule, CardModule, DialogModule, InputTextModule, PasswordModule,
    SelectModule, TableModule, TagModule, ToggleSwitchModule],
  templateUrl: './super-admin.html',
  styles: `.stats { display: grid; gap: 12px; grid-template-columns: repeat(4, minmax(0, 1fr)); } .stats strong { display: block; font-size: 2rem; } .stats span { color: var(--muted); font-weight: 650; } @media (max-width: 700px) { .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }`
})
export class SuperAdmin {
  private readonly api = inject(Api);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  readonly dashboard = signal<Dashboard | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly storeOpen = signal(false);
  readonly userOpen = signal(false);
  readonly resetUser = signal<User | null>(null);
  readonly dialogStyle = { width: 'min(92vw, 480px)' };
  newPassword = '';
  store: { id?: string; name: string; city: string; active: boolean } = { name: '', city: '', active: true };
  user = { name: '', email: '', storeId: '', password: '' };

  constructor() { void this.run(() => this.load()); }

  private async load() { this.dashboard.set(await this.api.request<Dashboard>('GET', '/superadmin/dashboard')); }

  storeName(id?: string) { return this.dashboard()?.stores.find((store) => store.id === id)?.name ?? 'Tienda'; }

  editStore(entry?: ManagedStore) {
    this.error.set('');
    this.store = entry ? { id: entry.id, name: entry.name, city: entry.city, active: entry.active }
      : { name: '', city: '', active: true };
    this.storeOpen.set(true);
  }

  saveStore() {
    void this.run(async () => {
      await this.api.request('PUT', '/superadmin/stores', this.store);
      this.storeOpen.set(false);
      await this.load();
      this.notify('Tienda guardada.');
    });
  }

  regenerate(entry: ManagedStore) {
    this.confirm('Regenerar código', 'El código anterior de ' + entry.name + ' dejará de funcionar.', 'Regenerar',
      async () => {
        await this.api.request('POST', '/admin/stores/' + entry.id + '/code');
        await this.load();
        this.notify('Nuevo código generado.');
      });
  }

  openUser() {
    this.error.set('');
    this.user = { name: '', email: '', storeId: '', password: '' };
    this.userOpen.set(true);
  }

  addUser() {
    void this.run(async () => {
      await this.api.request('POST', '/superadmin/users', this.user);
      this.userOpen.set(false);
      this.user = { name: '', email: '', storeId: '', password: '' };
      await this.load();
      this.notify('Administrador de tienda creado.');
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
        await this.load();
        this.notify('Cuenta eliminada.');
      });
  }

  private confirm(header: string, message: string, label: string, action: () => Promise<void>) {
    this.confirmation.confirm({
      header, message, acceptButtonProps: { label },
      rejectButtonProps: { label: 'Cancelar', outlined: true, severity: 'secondary' },
      accept: () => void this.run(action)
    });
  }

  private notify(summary: string) { this.messages.add({ severity: 'success', summary }); }

  private async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try { await action(); }
    catch (error) { this.error.set(errorText(error)); }
    finally { this.busy.set(false); }
  }
}
