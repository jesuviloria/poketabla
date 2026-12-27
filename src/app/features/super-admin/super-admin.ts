import { Clipboard } from '@angular/cdk/clipboard';
import { DatePipe } from '@angular/common';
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
import { Dashboard, LocationOption, ManagedStore, User } from '../../core/models';
import { locationLabel, withCityOption } from '../../shared/store-location';

interface AuditEntry {
  id: string;
  createdAt: string;
  actorEmail: string | null;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  ip: string | null;
}

const auditActions = new Map([
  ['auth.login', 'Inicio de sesión'],
  ['auth.password_change', 'Cambio de contraseña'],
  ['auth.password_reset_request', 'Solicitud de recuperación'],
  ['auth.password_reset_email', 'Envío de correo de recuperación'],
  ['auth.password_reset_link', 'Generación de enlace de recuperación'],
  ['auth.password_reset_complete', 'Recuperación de contraseña'],
  ['store.create', 'Creación de tienda'],
  ['store.update', 'Edición de tienda'],
  ['user.create', 'Creación de cuenta'],
  ['user.update', 'Edición de cuenta'],
  ['user.delete', 'Eliminación de cuenta'],
  ['standings.upload', 'Carga de clasificación'],
  ['store.card_image.update', 'Cambio de imagen de tarjeta'],
  ['store.card_image.delete', 'Restauración de imagen de tarjeta'],
  ['store.scoring.update', 'Cambio del sistema de puntos']
]);
const auditTargets = new Map([['store', 'Tienda'], ['user', 'Usuario'], ['tournament', 'Torneo']]);

const nonBlank: ValidatorFn = ({ value }) => typeof value === 'string' && value.trim() ? null : { required: true };
const maxPasswordBytes: ValidatorFn = ({ value }) => new TextEncoder().encode(value).length <= 72 ? null : { maxBytes: true };

@Component({
  imports: [DatePipe, FormsModule, ReactiveFormsModule, RouterLink, ButtonModule, CardModule, DialogModule, InputTextModule,
    PasswordModule, SelectModule, TableModule, TagModule, ToastModule, ToggleSwitchModule],
  templateUrl: './super-admin.html',
  styles: `.stats { display: grid; gap: 12px; grid-template-columns: repeat(4, minmax(0, 1fr)); } .stats strong { display: block; font-size: 2rem; } .stats span { color: var(--muted); font-weight: 650; } @media (max-width: 700px) { .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }`
})
export class SuperAdmin {
  readonly welcomeEmail = signal<{ sent: boolean; reason?: string } | null>(null);
  private readonly api = inject(ApiService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private readonly clipboard = inject(Clipboard);
  private readonly destroyRef = inject(DestroyRef);
  private readonly forms = inject(FormBuilder).nonNullable;
  readonly dashboard = signal<Dashboard | null>(null);
  readonly auditEntries = signal<AuditEntry[] | null>(null);
  readonly auditBusy = signal(false);
  readonly auditError = signal('');
  readonly auditActions = auditActions;
  readonly auditTargets = auditTargets;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly storeError = signal('');
  readonly userError = signal('');
  readonly editingStoreId = signal<string | undefined>(undefined);
  readonly storeOpen = signal(false);
  readonly userOpen = signal(false);
  readonly resetUser = signal<User | null>(null);
  readonly recoveryLink = signal<{ url: string; expiresAt: string } | null>(null);
  readonly dialogStyle = { width: 'min(92vw, 480px)' };
  readonly storeFields = this.forms.group({
    name: ['', nonBlank], countryCode: '', stateCode: '', city: ['', nonBlank], place: '', active: true
  });
  readonly countries = signal<LocationOption[]>([]);
  readonly states = signal<LocationOption[]>([]);
  readonly cities = signal<{ name: string }[]>([]);
  readonly locationBusy = signal(false);
  readonly locationError = signal('');
  readonly locationLabel = locationLabel;
  private locationRequest = 0;
  private originalStore?: ManagedStore;
  readonly userFields = this.forms.group({
    name: ['', nonBlank],
    email: ['', [Validators.required, Validators.email, Validators.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)]],
    storeId: ['', Validators.required],
    password: ['', [Validators.required, Validators.minLength(8), maxPasswordBytes]]
  });
  newPassword = '';

  constructor() {
    void this.run(() => this.load());
    void this.loadAudit();
  }

  private async load() { this.dashboard.set(await this.api.request<Dashboard>('GET', '/superadmin/dashboard')); }

  async loadAudit() {
    if (this.auditBusy()) return;
    this.auditBusy.set(true);
    this.auditError.set('');
    try { this.auditEntries.set(await this.api.request<AuditEntry[]>('GET', '/superadmin/audit-logs')); }
    catch (error) { this.auditError.set(errorText(error)); }
    finally { this.auditBusy.set(false); }
  }

  storeName(id?: string) { return this.dashboard()?.stores.find((store) => store.id === id)?.name ?? 'Tienda'; }

  editStore(entry?: ManagedStore) {
    this.storeError.set('');
    this.editingStoreId.set(entry?.id);
    this.originalStore = entry;
    this.storeFields.reset(entry ? {
      name: entry.name, city: entry.city, active: entry.active, countryCode: entry.countryCode ?? '',
      stateCode: entry.stateCode ?? '', place: entry.place ?? ''
    } : undefined);
    this.storeOpen.set(true);
    void this.loadLocations();
  }

  changeCountry() {
    this.storeFields.controls.stateCode.reset();
    this.changeState();
  }

  changeState() {
    this.storeFields.controls.city.reset();
    void this.loadLocations();
  }

  async loadLocations() {
    const request = ++this.locationRequest;
    const isCurrent = () => request === this.locationRequest && this.storeOpen() && !this.destroyRef.destroyed;
    const { countryCode, stateCode, city } = this.storeFields.getRawValue();
    const entry = this.originalStore;
    this.locationBusy.set(true);
    this.locationError.set('');
    this.states.set([]);
    this.cities.set(withCityOption([], city));
    try {
      const countries = this.countries().length ? this.countries() :
        await this.api.request<LocationOption[]>('GET', '/locations/countries');
      if (!isCurrent()) return;
      this.countries.set(this.withSavedOption(countries, entry?.countryCode, entry?.country));
      if (!countryCode) return;
      const path = '/locations/countries/' + encodeURIComponent(countryCode) + '/states';
      const states = await this.api.request<LocationOption[]>('GET', path);
      if (!isCurrent()) return;
      this.states.set(this.withSavedOption(states, entry?.countryCode === countryCode ? entry.stateCode : undefined, entry?.state));
      if (!stateCode) return;
      const cities = await this.api.request<{ name: string }[]>('GET', path + '/' + encodeURIComponent(stateCode) + '/cities');
      if (!isCurrent()) return;
      this.cities.set(withCityOption(cities, this.storeFields.controls.city.value));
    } catch (error) {
      if (isCurrent()) this.locationError.set(errorText(error));
    } finally {
      if (isCurrent()) this.locationBusy.set(false);
    }
  }

  private withSavedOption(options: LocationOption[], code?: string, name?: string) {
    return code && name && !options.some((option) => option.code === code) ? [...options, { code, name }] : options;
  }

  canSaveStore() {
    const { countryCode, stateCode } = this.storeFields.getRawValue();
    if (this.storeFields.invalid) return false;
    if (!countryCode) return !!this.editingStoreId() && !this.originalStore?.countryCode;
    return !this.locationBusy() && !this.locationError() && (!this.states().length || !!stateCode);
  }

  saveStore() {
    if (!this.canSaveStore()) return;
    void this.run(async () => {
      this.storeError.set('');
      const id = this.editingStoreId();
      const fields = this.storeFields.getRawValue();
      const country = this.countries().find(({ code }) => code === fields.countryCode)?.name ?? '';
      const state = this.states().find(({ code }) => code === fields.stateCode)?.name ?? '';
      try {
        await this.api.request(id ? 'PUT' : 'POST', '/superadmin/stores' + (id ? '/' + encodeURIComponent(id) : ''),
          { ...fields, country, state, city: fields.city.trim(), place: fields.place.trim() });
      }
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
    const copied = await this.copyText(code);
    this.notify(copied ? 'Código copiado.' : 'No se pudo copiar el código. Selecciónalo y cópialo manualmente.',
      copied ? 'success' : 'error');
  }

  private async copyText(value: string) {
    try { await navigator.clipboard.writeText(value); return true; }
    catch { return this.clipboard.copy(value); }
  }

  generateRecoveryLink(entry: User) {
    void this.run(async () => {
      const { resetPath, expiresAt } = await this.api.request<{ resetPath: string; expiresAt: string }>(
        'POST', '/superadmin/users/' + encodeURIComponent(entry.id) + '/reset-link');
      this.recoveryLink.set({ url: new URL(resetPath, window.location.origin).href, expiresAt });
      this.dashboard.update((data) => data && ({
        ...data, users: data.users.map((user) => user.id === entry.id ? { ...user, passwordResetRequestedAt: null } : user)
      }));
    });
  }

  async copyRecoveryLink(url: string) {
    const copied = await this.copyText(url);
    this.notify(copied ? 'Enlace copiado.' : 'No se pudo copiar el enlace. Selecciónalo y cópialo manualmente.',
      copied ? 'success' : 'error');
  }

  openUser() {
    this.welcomeEmail.set(null);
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
      try {
        const result = await this.api.request<{ welcomeEmail?: { sent: boolean; reason?: string } }>('POST', '/superadmin/users', account);
        this.welcomeEmail.set(result.welcomeEmail ?? null);
      }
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

  reset(entry: User) { this.updateUser(entry, { password: this.newPassword }, 'Contraseña temporal asignada.'); }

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

  downloadExcelTemplate() {
    void this.run(() => this.api.downloadExcelTemplate(), () => this.notify('No se pudo descargar la plantilla Excel.', 'error'));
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
