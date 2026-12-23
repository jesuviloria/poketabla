import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api, errorText, storeCode, StorePanel, Tournament, Upload } from './api';
import { Confirm } from './confirm';

@Component({
  imports: [DatePipe, FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, MatSlideToggleModule, RouterLink],
  template: `
    <div class="wrap page">
      @if (owner) { <a mat-button routerLink="/superadmin">← Administración general</a> }
      <div><p class="eyebrow">Administración de tienda</p>
        <h1 class="page-title">{{ panel()?.store?.name ?? 'Panel de tienda' }}</h1>
        <p class="subtitle">Administra tus torneos y publica nuevos resultados.</p></div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (notice()) { <p class="status" role="status">{{ notice() }}</p> }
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
                <input matInput name="tournamentName" [(ngModel)]="editing.name" required maxlength="120" />
              </mat-form-field>
              <mat-slide-toggle name="tournamentActive" [(ngModel)]="editing.active">Torneo activo</mat-slide-toggle>
              <div class="row">
                <button mat-flat-button [disabled]="busy() || !editing.name.trim()">{{ editing.id ? 'Guardar cambios' : 'Crear torneo' }}</button>
                @if (editing.id) { <button mat-button type="button" (click)="edit()">Cancelar edición</button> }
              </div>
            </form>
            @for (tournament of data.tournaments; track tournament.id) {
              <div class="list-row row between">
                <div><strong>{{ tournamentLabel(tournament) }}</strong><p>{{ tournament.playerCount }} jugadores</p></div>
                <div class="row"><span class="tag" [class.off]="!tournament.active">{{ tournament.active ? 'Activo' : 'Inactivo' }}</span>
                  <button mat-button (click)="edit(tournament)" [disabled]="busy()">Editar</button></div>
              </div>
            } @empty { <p class="empty">Crea un torneo para empezar.</p> }
          </section>
          <section class="panel stack">
            <div><h2>Subir Excel</h2><p class="subtitle">Publica resultados desde un archivo .xlsx, .xls o .csv (hasta 3 MB).</p></div>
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
                <label for="score-file">Archivo de resultados</label>
                <input #fileInput id="score-file" type="file" accept=".xlsx,.xls,.csv" [disabled]="busy()" (change)="file.set(fileInput.files?.item(0) ?? null)" />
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
      } @else if (!error()) { <p role="status">Cargando el panel…</p> }
    </div>
  `,
  styles: `input[type=file] { max-width: 100%; } .list-row strong { overflow-wrap: anywhere; }`
})
export class StoreAdmin {
  private readonly api = inject(Api);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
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
  readonly error = signal('');
  readonly notice = signal('');
  readonly file = signal<File | null>(null);
  editing: { id?: string; name: string; active: boolean } = { name: '', active: true };
  selectedTournamentId = '';
  mode: Upload['mode'] = 'replace';

  constructor() {
    if (this.id) void this.run(() => this.load());
    else this.error.set('Selecciona una tienda desde la administración general.');
  }

  private async load() {
    const data = await this.api.request<StorePanel>('GET', this.endpoint);
    this.panel.set(data);
    if (!this.selectedTournamentId) this.selectedTournamentId = data.tournaments[0]?.id ?? '';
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

  selectedTournament() {
    return this.panel()?.tournaments.find((t) => t.id === this.selectedTournamentId);
  }

  saveTournament(form: NgForm) {
    if (!this.editing.name.trim()) return;
    void this.run(async () => {
      const creating = !this.editing.id;
      const tournament = await this.api.request<Tournament>('PUT', this.endpoint + '/tournaments', this.editing);
      if (creating) this.selectedTournamentId = tournament.id;
      this.edit();
      form.resetForm({ tournamentName: '', tournamentActive: true });
      await this.load();
      this.notice.set('Torneo guardado.');
    });
  }

  copy(code: string) {
    void this.run(async () => {
      try { await navigator.clipboard.writeText(code); this.notice.set('Código copiado.'); }
      catch { this.error.set('No se pudo copiar el código. Puedes seleccionarlo y copiarlo manualmente.'); }
    });
  }

  async regenerate() {
    const confirmed = await firstValueFrom(this.dialog.open(Confirm, { data: {
      title: 'Regenerar código de acceso', message: 'El código anterior dejará de funcionar inmediatamente.', action: 'Regenerar'
    } }).afterClosed());
    if (confirmed) await this.run(async () => {
      await this.api.request('POST', this.endpoint + '/code');
      await this.load();
      this.notice.set('Nuevo código generado.');
    });
  }

  download() {
    void this.run(() => this.api.download('/admin/tournaments/' + this.selectedTournamentId + '/template'));
  }

  viewStandings() {
    const store = this.panel()?.store;
    const tournament = this.selectedTournament();
    if (!store || !tournament?.active) return;
    sessionStorage.setItem(storeCode(store.id), store.code);
    void this.router.navigate(['/tienda', store.id], { queryParams: { torneo: tournament.id } });
  }

  importFile(input: HTMLInputElement) {
    const file = this.file();
    const tournament = this.selectedTournament();
    if (!file || !tournament) return;
    void this.run(async () => {
      const body = new FormData();
      body.set('mode', this.mode);
      body.set('file', file);
      const url = '/admin/tournaments/' + tournament.id + '/import';
      let entry: Upload;
      try {
        entry = await this.api.request<Upload>('POST', url, body);
      } catch (error) {
        if (!(error instanceof HttpErrorResponse) || error.status !== 409 || error.error?.duplicateUpload !== true) throw error;
        const confirmed = await firstValueFrom(this.dialog.open(Confirm, { data: {
          title: 'Confirmar recarga de puntos',
          message: file.name + ' · ' + this.tournamentLabel(tournament) + '. ' + errorText(error),
          action: 'Volver a sumar de todas formas'
        } }).afterClosed());
        if (!confirmed) return;
        body.set('forceDuplicate', 'true');
        entry = await this.api.request<Upload>('POST', url, body);
      }
      this.file.set(null);
      input.value = '';
      await this.load();
      this.notice.set('Tabla actualizada · ' + entry.rows + ' filas procesadas.');
    });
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
