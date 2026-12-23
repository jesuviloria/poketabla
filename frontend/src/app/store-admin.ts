import { DatePipe } from '@angular/common';
import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api, errorText, storeCode, StorePanel, Tournament, Upload } from './api';
import { Confirm } from './confirm';

interface Feedback { message: string; error: boolean; }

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
            <a mat-stroked-button [routerLink]="['/tienda', store.id]" (click)="rememberCode(store.id, store.code)">Ver clasificación publicada</a>
          }
        }
      </div>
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
            <form class="stack" (ngSubmit)="saveTournament()">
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
                  <mat-select name="target" [(ngModel)]="target" required>
                    @for (tournament of data.tournaments; track tournament.id) {
                      <mat-option [value]="tournament.id">{{ tournamentLabel(tournament) }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
                <mat-form-field appearance="outline"><mat-label>Modo de actualización</mat-label>
                  <mat-select name="mode" [(ngModel)]="mode">
                    <mat-option value="replace">Reemplazar tabla</mat-option>
                    <mat-option value="accumulate">Sumar puntos</mat-option>
                  </mat-select>
                </mat-form-field>
                <p class="subtitle">{{ mode === 'replace' ? 'La tabla quedará solo con los jugadores del archivo.' : 'Se sumarán puntos y resultados por POP ID o nombre.' }}</p>
                <div class="file-picker">
                  <p id="file-help">La primera fila debe incluir <strong>Jugador</strong> y <strong>Puntos</strong>.</p>
                  <input #fileInput id="score-file" type="file" hidden accept=".xlsx,.xls,.csv" (change)="selectFile(fileInput)" />
                  <button mat-stroked-button type="button" aria-describedby="file-help file-name" (click)="fileInput.click()" [disabled]="busy()">Seleccionar archivo</button>
                  <p id="file-name" aria-live="polite">{{ file()?.name ?? 'Ningún archivo seleccionado' }}</p>
                </div>
                @if (uploadFeedback(); as feedback) {
                  <p [class]="feedback.error ? 'error' : 'status'" [attr.role]="feedback.error ? 'alert' : 'status'">{{ feedback.message }}</p>
                }
                <div class="row">
                  <button mat-flat-button [disabled]="busy() || !target || !file()">Subir resultados</button>
                  <button mat-button type="button" (click)="download()" [disabled]="busy() || !target">Descargar plantilla Excel</button>
                </div>
              </form>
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
  private readonly dialog = inject(MatDialog);
  private readonly tournamentNameInput = viewChild<ElementRef<HTMLInputElement>>('tournamentNameInput');
  readonly owner = this.api.currentUser()?.role === 'SUPER_ADMIN';
  private readonly id = this.route.snapshot.paramMap.get('id') ?? this.api.currentUser()?.storeId;
  private readonly endpoint = '/admin/stores/' + this.id;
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
  target = '';
  mode: Upload['mode'] = 'replace';

  constructor() {
    if (this.id) void this.run(() => this.load());
    else this.pageFeedback.set({ error: true, message: 'Selecciona una tienda desde la administración general.' });
  }

  private async load() {
    const data = await this.api.request<StorePanel>('GET', this.endpoint);
    this.panel.set(data);
    if (!this.target) this.target = data.tournaments[0]?.id ?? '';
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

  rememberCode(id: string, code: string) {
    sessionStorage.setItem(storeCode(id), code);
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
    void this.run(async () => {
      await this.api.request('PUT', this.endpoint + '/tournaments', this.editing);
      this.edit();
      await this.load();
      return 'Torneo guardado.';
    }, this.tournamentFeedback);
  }

  copy(code: string) {
    void this.run(async () => {
      try { await navigator.clipboard.writeText(code); return 'Código copiado.'; }
      catch { this.pageFeedback.set({ error: true, message: 'No se pudo copiar el código. Puedes seleccionarlo y copiarlo manualmente.' }); }
    });
  }

  async regenerate() {
    const confirmed = await firstValueFrom(this.dialog.open(Confirm, { data: {
      title: 'Regenerar código de acceso', message: 'El código anterior dejará de funcionar inmediatamente.', action: 'Regenerar'
    } }).afterClosed());
    if (confirmed) await this.run(async () => {
      await this.api.request('POST', this.endpoint + '/code');
      await this.load();
      return 'Nuevo código generado.';
    });
  }

  download() {
    void this.run(() => this.api.download('/admin/tournaments/' + this.target + '/template'), this.uploadFeedback);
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
      return 'Tabla actualizada · ' + (entry.rows === 1 ? '1 fila procesada.' : entry.rows + ' filas procesadas.');
    }, this.uploadFeedback);
  }

  private async run(action: () => Promise<string | void>, feedback = this.pageFeedback) {
    if (this.busy()) return;
    this.busy.set(true);
    feedback.set(null);
    try {
      const message = await action();
      if (message) feedback.set({ error: false, message });
    }
    catch (error) { feedback.set({ error: true, message: errorText(error) }); }
    finally { this.busy.set(false); }
  }
}
