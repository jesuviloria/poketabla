import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { map } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorText } from '../../core/http-error';
import { AuditPlayer, ScoringConfig, StorePanel, Tournament, Upload } from '../../core/models';
import { StoreCardBanner } from '../../shared/store-card-banner';
import { copyStoreLink } from '../../shared/store-link';
import { StoreQr } from '../../shared/store-qr';
import { tournamentsInArchiveView } from '../../shared/tournament-archive';

interface Feedback { message: string; error: boolean; }

const accessNotices = new Map([
  ['superadmin', 'No tienes permiso para acceder al panel de Super Administrador.'],
  ['tienda', 'No tienes permiso para administrar esta tienda.']
]);

@Component({
  imports: [DatePipe, FormsModule, RouterLink, ButtonModule, InputTextModule, SelectModule, TableModule,
    DialogModule, TagModule, TextareaModule, ToggleSwitchModule, StoreCardBanner, StoreQr],
  templateUrl: './store-admin.html',
  styles: `
    .file-picker { display: grid; gap: 8px; justify-items: start; }
    .file-picker button { min-height: 44px; }
    #file-name { color: var(--muted); overflow-wrap: anywhere; }
    .banner-preview { border-radius: var(--panel-radius); min-width: 0; --store-banner-height: 9rem; }
    .banner-preview strong { overflow-wrap: anywhere; font-size: 1.35rem; }
    .banner-settings { align-items: center; }
    .banner-file { min-width: 0; color: var(--muted); overflow-wrap: anywhere; }
  `
})
export class StoreAdmin {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmation = inject(ConfirmationService);
  private readonly tournamentNameInput = viewChild<ElementRef<HTMLInputElement>>('tournamentNameInput');
  readonly owner = this.auth.currentUser()?.role === 'SUPER_ADMIN';
  readonly accessNotice = toSignal(this.route.queryParamMap.pipe(map((params) => accessNotices.get(params.get('aviso') ?? ''))));
  private id = '';
  private revision = 0;
  private get endpoint() { return '/admin/stores/' + encodeURIComponent(this.id); }
  readonly panel = signal<StorePanel | null>(null);
  readonly archiveView = signal(false);
  readonly visibleTournaments = computed(() => tournamentsInArchiveView(this.panel()?.tournaments ?? [], this.archiveView()));
  private readonly tournamentNameCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const { name } of this.panel()?.tournaments ?? []) counts.set(name, (counts.get(name) ?? 0) + 1);
    return counts;
  });
  readonly tournamentOptions = computed(() => this.panel()?.tournaments.map((tournament) => ({
    id: tournament.id, label: this.tournamentLabel(tournament) + (tournament.archived ? ' (archivado)' : '')
  })) ?? []);
  readonly modes = [
    { value: 'replace', label: 'Reemplazar tabla' },
    { value: 'accumulate', label: 'Sumar puntos' }
  ];
  readonly busy = signal(false);
  readonly pageFeedback = signal<Feedback | null>(null);
  readonly tournamentFeedback = signal<Feedback | null>(null);
  readonly uploadFeedback = signal<Feedback | null>(null);
  readonly results = signal<AuditPlayer[] | null>(null);
  readonly resultsFeedback = signal<Feedback | null>(null);
  readonly decklistFeedback = signal<Feedback | null>(null);
  readonly decklistPlayer = signal<AuditPlayer | null>(null);
  decklist = '';
  readonly bannerFeedback = signal<Feedback | null>(null);
  readonly scoringFeedback = signal<Feedback | null>(null);
  readonly placementScoring = computed(() => this.panel()?.store.scoringConfig?.mode === 'placement');
  readonly bannerFile = signal<File | null>(null);
  readonly file = signal<File | null>(null);
  editing: { id?: string; name: string; active: boolean; season: string; date: string } =
    { name: '', active: true, season: '', date: '' };
  selectedTournamentId = '';
  uploadSeason = '';
  uploadDate = '';
  mode: Upload['mode'] = 'replace';
  scoring: ScoringConfig = { mode: 'standard', tiers: [], participationPoints: 0 };

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.revision++;
      this.id = params.get('id') ?? this.auth.currentUser()?.storeId ?? '';
      this.panel.set(null);
      this.archiveView.set(false);
      this.busy.set(false);
      this.file.set(null);
      this.pageFeedback.set(null);
      this.uploadFeedback.set(null);
      this.clearResults();
      this.bannerFeedback.set(null);
      this.scoringFeedback.set(null);
      this.bannerFile.set(null);
      this.selectedTournamentId = '';
      this.uploadSeason = '';
      this.uploadDate = '';
      this.mode = 'replace';
      this.edit();
      if (this.id) void this.run(async (revision) => { await this.load(revision); });
      else this.pageFeedback.set({ error: true, message: 'Selecciona una tienda desde la administración general.' });
    });
  }

  private async load(revision: number) {
    const data = await this.api.request<StorePanel>('GET', this.endpoint);
    if (revision !== this.revision) return false;
    if (!this.panel()) this.scoring = structuredClone(data.store.scoringConfig ??
      { mode: 'standard', tiers: [], participationPoints: 0 });
    this.panel.set(data);
    if (!this.selectedTournamentId) this.selectedTournamentId = data.tournaments[0]?.id ?? '';
    return true;
  }

  usePlacementTemplate() {
    this.scoring = { mode: 'placement', participationPoints: 1, tiers: [
      { from: 1, to: 1, points: 5 }, { from: 2, to: 2, points: 4 },
      { from: 3, to: 3, points: 3 }, { from: 4, to: 8, points: 2 }
    ] };
  }

  addScoringTier() {
    const next = Math.max(0, ...this.scoring.tiers.map((tier) => tier.to)) + 1;
    this.scoring.tiers.push({ from: next, to: next, points: 0 });
  }

  saveScoring() {
    void this.run(async (revision) => {
      const config = await this.api.updateStoreScoring(this.scoring);
      if (revision !== this.revision) return;
      this.scoring = structuredClone(config);
      this.panel.update((data) => data && { ...data, store: { ...data.store, scoringConfig: config } });
      if (config.mode === 'placement') this.mode = 'replace';
      return 'Sistema de puntos guardado.';
    }, this.scoringFeedback);
  }

  edit(tournament?: Tournament) {
    this.tournamentFeedback.set(null);
    this.editing = tournament
      ? { id: tournament.id, name: tournament.name, active: tournament.active, season: tournament.season ?? '', date: tournament.date ?? '' }
      : { name: '', active: true, season: '', date: '' };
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

  selectBanner(input: HTMLInputElement) {
    this.bannerFile.set(input.files?.item(0) ?? null);
    this.bannerFeedback.set(null);
  }

  saveBanner(input: HTMLInputElement, clear = false) {
    const file = this.bannerFile();
    if (!clear && !file) return;
    void this.run(async (revision) => {
      const form = new FormData();
      if (file && !clear) form.set('file', file);
      const { cardImage } = await this.api.request<{ cardImage: string }>(
        clear ? 'DELETE' : 'POST', '/admin/store/card-image', clear ? undefined : form
      );
      if (revision !== this.revision || this.destroyRef.destroyed) return;
      this.panel.update((data) => data && ({ ...data, store: { ...data.store, cardImage } }));
      this.bannerFile.set(null);
      input.value = '';
      return clear ? 'Se restauró el fondo de PokeTabla.' : 'Imagen de la tarjeta actualizada.';
    }, this.bannerFeedback);
  }

  tournamentName(id: string) {
    const tournament = this.panel()?.tournaments.find((t) => t.id === id);
    return tournament ? this.tournamentLabel(tournament) : 'Torneo';
  }

  tournamentLabel(tournament: Tournament) {
    return (this.tournamentNameCounts().get(tournament.name) ?? 0) > 1
      ? tournament.name + ' · ID: ' + tournament.id : tournament.name;
  }

  selectedTournament() {
    return this.panel()?.tournaments.find((t) => t.id === this.selectedTournamentId);
  }

  selectUploadTournament(id: string) {
    this.selectedTournamentId = id;
    this.uploadSeason = '';
    this.uploadDate = '';
    this.clearResults();
  }

  private clearResults() {
    this.results.set(null);
    this.resultsFeedback.set(null);
    this.closeDecklist();
  }

  viewResults() {
    const tournament = this.selectedTournament();
    if (!tournament) return;
    void this.run(async (revision) => {
      const results = await this.api.request<AuditPlayer[]>('GET',
        '/admin/tournaments/' + encodeURIComponent(tournament.id) + '/results');
      if (revision === this.revision) this.results.set(results);
    }, this.resultsFeedback);
  }

  openDecklist(player: AuditPlayer) {
    this.decklistPlayer.set(player);
    this.decklist = player.decklist;
    this.decklistFeedback.set(null);
  }

  closeDecklist() {
    this.decklistPlayer.set(null);
    this.decklist = '';
    this.decklistFeedback.set(null);
  }

  saveDecklist() {
    const player = this.decklistPlayer();
    const tournament = this.selectedTournament();
    if (!player || !tournament || this.decklist.trim().length > 10_000) return;
    void this.run(async (revision) => {
      const { decklist } = await this.api.request<{ decklist: string }>('PATCH',
        '/store/tournaments/' + encodeURIComponent(tournament.id) + '/results/' + encodeURIComponent(player.id) + '/decklist',
        { decklist: this.decklist });
      if (revision !== this.revision) return;
      this.results.update((rows) => rows?.map((row) => row.id === player.id ? { ...row, decklist } : row) ?? null);
      this.closeDecklist();
      this.resultsFeedback.set({ message: 'Decklist guardada.', error: false });
    }, this.decklistFeedback);
  }

  saveTournament(form: NgForm) {
    if (!this.editing.name.trim()) return;
    void this.run(async (revision) => {
      const creating = !this.editing.id;
      const tournament = await this.api.request<Tournament>('PUT', this.endpoint + '/tournaments', this.editing);
      if (revision !== this.revision) return;
      if (creating) {
        this.selectUploadTournament(tournament.id);
        this.archiveView.set(false);
      }
      this.edit();
      form.resetForm({ tournamentName: '', tournamentActive: true, tournamentSeason: '', tournamentDate: '' });
      if (await this.load(revision)) return 'Torneo guardado.';
    }, this.tournamentFeedback);
  }

  toggleArchive(tournament: Tournament) {
    const archived = !tournament.archived;
    void this.run(async (revision) => {
      await this.api.request<Tournament>('PATCH', '/store/tournaments/' + encodeURIComponent(tournament.id) + '/archive', { archived });
      if (await this.load(revision)) return archived ? 'Torneo archivado.' : 'Torneo restaurado.';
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

  copyLink(storeId: string) {
    void this.run(async (revision) => {
      if (await copyStoreLink(storeId)) return 'Enlace copiado';
      if (revision === this.revision) {
        this.pageFeedback.set({ error: true, message: 'No se pudo copiar el enlace.' });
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
        if (current !== this.revision || this.destroyRef.destroyed) return;
        void this.run(async (revision) => {
          await this.api.request('POST', this.endpoint + '/code');
          if (await this.load(revision)) return 'Nuevo código generado.';
        });
      }
    });
  }

  download() {
    void this.run(() => this.api.downloadExcelTemplate(), this.uploadFeedback);
  }

  viewStandings() {
    const store = this.panel()?.store;
    const tournament = this.selectedTournament();
    if (!store || !tournament?.active) return;
    void this.router.navigate(['/tienda', store.id], {
      queryParams: { torneo: tournament.id }, info: { storeId: store.id, code: store.code }
    });
  }

  importFile(input: HTMLInputElement) {
    const file = this.file();
    const tournament = this.selectedTournament();
    if (!file || !tournament) return;
    void this.run(async (revision) => {
      const body = new FormData();
      body.set('mode', this.placementScoring() ? 'replace' : this.mode);
      body.set('file', file);
      const season = this.uploadSeason.trim();
      if (season) body.set('season', season);
      if (this.uploadDate) body.set('date', this.uploadDate);
      const url = '/admin/tournaments/' + tournament.id + '/import';
      let entry: Upload;
      try {
        entry = await this.api.request<Upload>('POST', url, body);
      } catch (error) {
        if (revision !== this.revision) return;
        if (!(error instanceof HttpErrorResponse) || error.status !== 409 || error.error?.duplicateUpload !== true) throw error;
        const confirmed = await new Promise<boolean>((resolve) => this.confirmation.confirm({
          header: 'Confirmar recarga de puntos',
          message: file.name + ' · ' + this.tournamentLabel(tournament) + '. ' + errorText(error),
          acceptButtonProps: { label: 'Volver a sumar de todas formas' },
          rejectButtonProps: { label: 'Cancelar', outlined: true, severity: 'secondary' },
          defaultFocus: 'reject',
          accept: () => resolve(true),
          reject: () => resolve(false)
        }));
        if (!confirmed || revision !== this.revision || this.destroyRef.destroyed) return;
        body.set('forceDuplicate', 'true');
        entry = await this.api.request<Upload>('POST', url, body);
      }
      if (revision !== this.revision) return;
      this.file.set(null);
      this.uploadSeason = '';
      this.uploadDate = '';
      this.clearResults();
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
