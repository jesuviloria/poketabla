import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule, NgForm } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { Api, errorText, StorePanel, Tournament, Upload } from './api';
import { Confirm } from './confirm';

interface Feedback { message: string; error: boolean; }

const accessNotices = new Map([
  ['superadmin', 'No tienes permiso para acceder al panel de Super Administrador.'],
  ['tienda', 'No tienes permiso para administrar esta tienda.']
]);

@Component({
  imports: [DatePipe, FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, MatSlideToggleModule, RouterLink],
  template: `
    <div class="wrap page">
      @if (owner) { <a mat-button routerLink="/superadmin">← Administración general</a> }
      <div class="row between">
        <div><p class="eyebrow">Administración de tienda</p>
          <h1 class="page-title">{{ panel()?.store?.name ?? 'Panel de tienda' }}</h1>
          <p class="subtitle">Administra tus torneos y publica nuevos resultados.</p></div>
        @if (panel()?.store; as store) {
          @if (store.active) {
            <a mat-stroked-button [routerLink]="['/tienda', store.id]" [info]="{ storeId: store.id, code: store.code }">Ver clasificación de la tienda</a>
          }
        }
      </div>
      @if (accessNotice(); as message) { <p class="status" role="status">{{ message }}</p> }
      @if (pageFeedback(); as feedback) {
        <p [class]="feedback.error ? 'error' : 'status'" [attr.role]="feedback.error ? 'alert' : 'status'">{{ feedback.message }}</p>
      }
      @if (panel(); as data) {
        <section class="panel row between">
          <div><h2>Código de acceso</h2><p class="subtitle">Compártelo solo con quienes puedan ver las tablas de {{ data.store.city }}.</p></div>
          <div class="row"><code>{{ data.store.code }}</code>
            <button mat-stroked-button (click)="copy(data.store.code)" [disabled]="busy()">Copiar</button>
            <button mat-button (click)="regenerate()" [disabled]="busy()">Regenerar código</button></div>
        </section>
        <div class="grid">
          <section class="panel stack">
            <h2>Torneos</h2>
            <form class="stack" #tournamentForm="ngForm" (ngSubmit)="saveTournament(tournamentForm)">
              <mat-form-field appearance="outline">
                <mat-label>{{ editing.id ? 'Editar nombre' : 'Nombre del nuevo torneo' }}</mat-label>
                <input #tournamentNameInput matInput name="tournamentName" [(ngModel)]="editing.name" required maxlength="120" />
              </mat-form-field>
              <mat-slide-toggle name="tournamentActive" [(ngModel)]="editing.active">Torneo activo</mat-slide-toggle>
              <div class="row">
                <button mat-flat-button [disabled]="busy() || !editing.name.trim()">{{ editing.id ? 'Guardar cambios' : 'Crear torneo' }}</button>
                @if (editing.id) { <button mat-button type="button" (click)="edit()">Cancelar edición</button> }
              </div>
              @if (tournamentFeedback(); as feedback) {
                <p [class]="feedback.error ? 'error' : 'status'" [attr.role]="feedback.error ? 'alert' : 'status'">{{ feedback.message }}</p>
              }
            </form>
            @for (tournament of data.tournaments; track tournament.id) {
              <div class="list-row row between">
                <div><strong>{{ tournamentLabel(tournament) }}</strong><p>{{ tournament.playerCount }} jugadores</p></div>
                <div class="row"><span class="tag" [class.off]="!tournament.active">{{ tournament.active ? 'Activo' : 'Inactivo' }}</span>
                  <button mat-button (click)="edit(tournament)" [disabled]="busy()">Editar</button></div>
              </div>
            } @empty { <p class="empty">Crea un torneo para empezar.</p> }
          </section>
          <section class="panel stack upload">
            <div><h2>Subir Excel o CSV</h2><p class="subtitle">Publica resultados desde un archivo .xlsx, .xls o .csv (hasta 3 MB).</p></div>
            @if (data.tournaments.length) {
              <form class="stack" (ngSubmit)="importFile(fileInput)">
                <mat-form-field appearance="outline"><mat-label>Torneo</mat-label>
                  <mat-select name="target" [(ngModel)]="selectedTournamentId" [disabled]="busy()" required>
                    @for (tournament of data.tournaments; track tournament.id) {
                      <mat-option [value]="tournament.id">{{ tournamentLabel(tournament) }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
                <mat-form-field appearance="outline"><mat-label>Modo de actualización</mat-label>
                  <mat-select name="mode" [(ngModel)]="mode" [disabled]="busy()">
                    <mat-option value="replace">Reemplazar tabla</mat-option>
                    <mat-option value="accumulate">Sumar puntos</mat-option>
                  </mat-select>
                </mat-form-field>
                <p class="subtitle">{{ mode === 'replace' ? 'La tabla quedará solo con los jugadores del archivo.' : 'Se sumarán puntos y resultados por POP ID o nombre.' }}</p>
                <div class="file-picker">
                  <p id="file-help">Incluye las columnas <strong>Jugador</strong> y <strong>Puntos</strong> entre las primeras 10 filas con contenido.</p>
                  <input #fileInput id="score-file" type="file" hidden accept=".xlsx,.xls,.csv" (change)="selectFile(fileInput)" />
                  <button mat-stroked-button type="button" aria-describedby="file-help file-name" (click)="fileInput.click()" [disabled]="busy()">Seleccionar archivo</button>
                  <p id="file-name" aria-live="polite">{{ file()?.name ?? 'Ningún archivo seleccionado' }}</p>
                </div>
                @if (uploadFeedback(); as feedback) {
                  <p [class]="feedback.error ? 'error' : 'status'" [attr.role]="feedback.error ? 'alert' : 'status'">{{ feedback.message }}</p>
                }
                <div class="row">
                  <button mat-flat-button [disabled]="busy() || !selectedTournamentId || !file()">Subir resultados</button>
                  <button mat-button type="button" (click)="download()" [disabled]="busy() || !selectedTournamentId">Descargar plantilla Excel</button>
                </div>
              </form>
              @if (selectedTournament()?.active) {
                <div><button mat-stroked-button (click)="viewStandings()" [disabled]="busy()">Ver clasificación publicada</button></div>
              } @else if (selectedTournament()) {
                <p class="subtitle">Activa el torneo para consultar su clasificación publicada.</p>
              }
            } @else { <p class="empty">Primero crea un torneo para descargar la plantilla y subir resultados.</p> }
          </section>
        </div>
        <section class="panel stack">
          <h2>Historial de cargas</h2>
          @for (entry of data.uploads; track entry.id) {
            <div class="list-row row between">
              <div><strong>{{ entry.filename }}</strong><p>{{ tournamentName(entry.tournamentId) }} · {{ entry.at | date:'medium' }}</p></div>
              <div class="row"><span class="tag">{{ entry.mode === 'replace' ? 'Reemplazar tabla' : 'Sumar puntos' }}</span><span>{{ entry.rows }} filas</span></div>
            </div>
          } @empty { <p class="empty">Aún no se han cargado resultados.</p> }
        </section>
      } @else if (!pageFeedback()) { <p role="status">Cargando el panel…</p> }
    </div>
  `,
  styles: `
    .upload, .upload form, .upload mat-form-field { min-width: 0; max-width: 100%; }
    .file-picker { display: grid; gap: 8px; justify-items: start; }
    .file-picker button { min-height: 44px; }
    #file-name { color: var(--muted); overflow-wrap: anywhere; }
    .list-row strong { overflow-wrap: anywhere; }
  `
})
export class StoreAdmin {
  private readonly api = inject(Api);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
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
  readonly busy = signal(false);
  readonly pageFeedback = signal<Feedback | null>(null);
  readonly tournamentFeedback = signal<Feedback | null>(null);
  readonly uploadFeedback = signal<Feedback | null>(null);
  readonly file = signal<File | null>(null);
  editing: { id?: string; name: string; active: boolean } = { name: '', active: true };
  selectedTournamentId = '';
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
      this.selectedTournamentId = '';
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
    if (!this.selectedTournamentId) this.selectedTournamentId = data.tournaments[0]?.id ?? '';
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

  selectedTournament() {
    return this.panel()?.tournaments.find((t) => t.id === this.selectedTournamentId);
  }

  saveTournament(form: NgForm) {
    if (!this.editing.name.trim()) return;
    void this.run(async (revision) => {
      const creating = !this.editing.id;
      const tournament = await this.api.request<Tournament>('PUT', this.endpoint + '/tournaments', this.editing);
      if (revision !== this.revision) return;
      if (creating) this.selectedTournamentId = tournament.id;
      this.edit();
      form.resetForm({ tournamentName: '', tournamentActive: true });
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

  async regenerate() {
    const current = this.revision;
    const confirmed = await firstValueFrom(this.dialog.open(Confirm, { data: {
      title: 'Regenerar código de acceso', message: 'El código anterior dejará de funcionar inmediatamente.', action: 'Regenerar'
    } }).afterClosed());
    if (confirmed && current === this.revision) await this.run(async (revision) => {
      await this.api.request('POST', this.endpoint + '/code');
      if (revision === this.revision && await this.load(revision)) return 'Nuevo código generado.';
    });
  }

  download() {
    void this.run(() => this.api.download('/admin/tournaments/' + this.selectedTournamentId + '/template'), this.uploadFeedback);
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
      body.set('mode', this.mode);
      body.set('file', file);
      const url = '/admin/tournaments/' + tournament.id + '/import';
      let entry: Upload;
      try {
        entry = await this.api.request<Upload>('POST', url, body);
      } catch (error) {
        if (revision !== this.revision) return;
        if (!(error instanceof HttpErrorResponse) || error.status !== 409 || error.error?.duplicateUpload !== true) throw error;
        const confirmed = await firstValueFrom(this.dialog.open(Confirm, { data: {
          title: 'Confirmar recarga de puntos',
          message: file.name + ' · ' + this.tournamentLabel(tournament) + '. ' + errorText(error),
          action: 'Volver a sumar de todas formas'
        } }).afterClosed());
        if (!confirmed || revision !== this.revision) return;
        body.set('forceDuplicate', 'true');
        entry = await this.api.request<Upload>('POST', url, body);
      }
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
