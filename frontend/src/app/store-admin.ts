import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { Api, errorText, StorePanel, Tournament, Upload } from './api';

@Component({
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, InputTextModule, SelectModule, TableModule,
    TagModule, ToggleSwitchModule],
  templateUrl: './store-admin.html'
})
export class StoreAdmin {
  private readonly api = inject(Api);
  private readonly route = inject(ActivatedRoute);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  readonly owner = this.api.currentUser()?.role === 'SUPER_ADMIN';
  private readonly id = this.route.snapshot.paramMap.get('id') ?? this.api.currentUser()?.storeId;
  private readonly endpoint = '/admin/stores/' + this.id;
  readonly panel = signal<StorePanel | null>(null);
  private readonly tournamentNameCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const { name } of this.panel()?.tournaments ?? []) counts.set(name, (counts.get(name) ?? 0) + 1);
    return counts;
  });
  readonly tournamentOptions = computed(() => this.panel()?.tournaments.map((tournament) => ({
    id: tournament.id, label: this.tournamentLabel(tournament)
  })) ?? []);
  readonly modes = [
    { value: 'replace', label: 'Reemplazar tabla' },
    { value: 'accumulate', label: 'Sumar puntos' }
  ];
  readonly busy = signal(false);
  readonly error = signal('');
  readonly file = signal<File | null>(null);
  editing: { id?: string; name: string; active: boolean } = { name: '', active: true };
  target = '';
  mode: Upload['mode'] = 'replace';

  constructor() {
    if (this.id) void this.run(() => this.load());
    else this.error.set('Selecciona una tienda desde la administración general.');
  }

  private async load() {
    const data = await this.api.request<StorePanel>('GET', this.endpoint);
    this.panel.set(data);
    if (!this.target) this.target = data.tournaments[0]?.id ?? '';
  }

  edit(tournament?: Tournament) {
    this.editing = tournament
      ? { id: tournament.id, name: tournament.name, active: tournament.active }
      : { name: '', active: true };
  }

  tournamentName(id: string) {
    const tournament = this.panel()?.tournaments.find((t) => t.id === id);
    return tournament ? this.tournamentLabel(tournament) : 'Torneo';
  }

  tournamentLabel(tournament: Tournament) {
    return (this.tournamentNameCounts().get(tournament.name) ?? 0) > 1
      ? tournament.name + ' · ID: ' + tournament.id : tournament.name;
  }

  saveTournament() {
    if (!this.editing.name.trim()) return;
    void this.run(async () => {
      await this.api.request('PUT', this.endpoint + '/tournaments', this.editing);
      this.edit();
      await this.load();
      this.notify('Torneo guardado.');
    });
  }

  copy(code: string) {
    void this.run(async () => {
      try { await navigator.clipboard.writeText(code); this.notify('Código copiado.'); }
      catch { this.error.set('No se pudo copiar el código. Puedes seleccionarlo y copiarlo manualmente.'); }
    });
  }

  regenerate() {
    this.confirmation.confirm({
      header: 'Regenerar código de acceso',
      message: 'El código anterior dejará de funcionar inmediatamente.',
      acceptButtonProps: { label: 'Regenerar' },
      rejectButtonProps: { label: 'Cancelar', outlined: true, severity: 'secondary' },
      accept: () => void this.run(async () => {
        await this.api.request('POST', this.endpoint + '/code');
        await this.load();
        this.notify('Nuevo código generado.');
      })
    });
  }

  download() {
    void this.run(() => this.api.download('/admin/tournaments/' + this.target + '/template'));
  }

  importFile(input: HTMLInputElement) {
    const file = this.file();
    if (!file || !this.target) return;
    void this.run(async () => {
      const body = new FormData();
      body.set('mode', this.mode);
      body.set('file', file);
      const entry = await this.api.request<Upload>('POST', '/admin/tournaments/' + this.target + '/import', body);
      this.file.set(null);
      input.value = '';
      await this.load();
      this.notify('Tabla actualizada · ' + entry.rows + ' filas procesadas.');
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
