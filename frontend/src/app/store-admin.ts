import { DatePipe } from '@angular/common';
import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { map } from 'rxjs';
import { Api, errorText, StorePanel, Tournament, Upload } from './api';

interface Feedback { message: string; error: boolean; }

const accessNotices = new Map([
  ['superadmin', 'No tienes permiso para acceder al panel de Super Administrador.'],
  ['tienda', 'No tienes permiso para administrar esta tienda.']
]);

@Component({
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, InputTextModule, SelectModule, TableModule,
    TagModule, ToggleSwitchModule],
  templateUrl: './store-admin.html',
  styles: `
    .file-picker { display: grid; gap: 8px; justify-items: start; }
    .file-picker button { min-height: 44px; }
    #file-name { color: var(--muted); overflow-wrap: anywhere; }
  `
})
export class StoreAdmin {
  private readonly api = inject(Api);
  private readonly route = inject(ActivatedRoute);
  private readonly confirmation = inject(ConfirmationService);
  private readonly tournamentNameInput = viewChild<ElementRef<HTMLInputElement>>('tournamentNameInput');
  readonly owner = this.api.currentUser()?.role === 'SUPER_ADMIN';
  readonly accessNotice = toSignal(this.route.queryParamMap.pipe(map((params) => accessNotices.get(params.get('aviso') ?? ''))));
  private id = '';
  private revision = 0;
  private get endpoint() { return '/admin/stores/' + encodeURIComponent(this.id); }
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
  readonly pageFeedback = signal<Feedback | null>(null);
  readonly tournamentFeedback = signal<Feedback | null>(null);
  readonly uploadFeedback = signal<Feedback | null>(null);
  readonly file = signal<File | null>(null);
  editing: { id?: string; name: string; active: boolean } = { name: '', active: true };
  target = '';
  mode: Upload['mode'] = 'replace';

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.revision++;
      this.id = params.get('id') ?? this.api.currentUser()?.storeId ?? '';
      this.panel.set(null);
      this.busy.set(false);
      this.file.set(null);
      this.pageFeedback.set(null);
      this.uploadFeedback.set(null);
      this.target = '';
      this.mode = 'replace';
      this.edit();
      if (this.id) void this.run(async (revision) => { await this.load(revision); });
      else this.pageFeedback.set({ error: true, message: 'Selecciona una tienda desde la administración general.' });
    });
  }

  private async load(revision: number) {
    const data = await this.api.request<StorePanel>('GET', this.endpoint);
    if (revision !== this.revision) return false;
    this.panel.set(data);
    if (!this.target) this.target = data.tournaments[0]?.id ?? '';
    return true;
  }

  edit(tournament?: Tournament) {
    this.tournamentFeedback.set(null);
    this.editing = tournament
      ? { id: tournament.id, name: tournament.name, active: tournament.active }
      : { name: '', active: true };
    if (tournament) {
      const input = this.tournamentNameInput()?.nativeElement;
      input?.focus({ preventScroll: true });
      input?.form?.scrollIntoView({ block: 'center' });
    }
  }

  selectFile(input: HTMLInputElement) {
    this.file.set(input.files?.item(0) ?? null);
    this.uploadFeedback.set(null);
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
    void this.run(async (revision) => {
      await this.api.request('PUT', this.endpoint + '/tournaments', this.editing);
      if (revision !== this.revision) return;
      this.edit();
      if (await this.load(revision)) return 'Torneo guardado.';
    }, this.tournamentFeedback);
  }

  copy(code: string) {
    void this.run(async (revision) => {
      try { await navigator.clipboard.writeText(code); return 'Código copiado.'; }
      catch {
        if (revision === this.revision) {
          this.pageFeedback.set({ error: true, message: 'No se pudo copiar el código. Puedes seleccionarlo y copiarlo manualmente.' });
        }
      }
    });
  }

  regenerate() {
    const current = this.revision;
    this.confirmation.confirm({
      header: 'Regenerar código de acceso',
      message: 'El código anterior dejará de funcionar inmediatamente.',
      acceptButtonProps: { label: 'Regenerar' },
      rejectButtonProps: { label: 'Cancelar', outlined: true, severity: 'secondary' },
      accept: () => {
        if (current !== this.revision) return;
        void this.run(async (revision) => {
          await this.api.request('POST', this.endpoint + '/code');
          if (await this.load(revision)) return 'Nuevo código generado.';
        });
      }
    });
  }

  download() {
    void this.run(() => this.api.download('/admin/tournaments/' + this.target + '/template'), this.uploadFeedback);
  }

  importFile(input: HTMLInputElement) {
    const file = this.file();
    if (!file || !this.target) return;
    void this.run(async (revision) => {
      const body = new FormData();
      body.set('mode', this.mode);
      body.set('file', file);
      const entry = await this.api.request<Upload>('POST', '/admin/tournaments/' + this.target + '/import', body);
      if (revision !== this.revision) return;
      this.file.set(null);
      input.value = '';
      if (!await this.load(revision)) return;
      return 'Tabla actualizada · ' + (entry.rows === 1 ? '1 fila procesada.' : entry.rows + ' filas procesadas.');
    }, this.uploadFeedback);
  }

  private async run(action: (revision: number) => Promise<string | void>, feedback = this.pageFeedback) {
    if (this.busy()) return;
    const revision = this.revision;
    this.busy.set(true);
    feedback.set(null);
    try {
      const message = await action(revision);
      if (revision === this.revision && message) feedback.set({ error: false, message });
    }
    catch (error) { if (revision === this.revision) feedback.set({ error: true, message: errorText(error) }); }
    finally { if (revision === this.revision) this.busy.set(false); }
  }
}
