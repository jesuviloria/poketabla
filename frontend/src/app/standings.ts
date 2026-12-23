import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { Api, errorText, Player, StandingsView, storeCode } from './api';

const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

@Component({
  imports: [RouterLink, FormsModule, ButtonModule, InputTextModule, SelectModule, TableModule, TagModule],
  template: `
    <div class="wrap page">
      <a pButton variant="text" [routerLink]="support ? '/superadmin' : '/'">← {{ support ? 'Administración general' : 'Tiendas' }}</a>
      @if (gate()) {
        <section class="gate stack" aria-labelledby="store-access-title">
          <div><p class="eyebrow">Clasificación privada</p><h1 class="page-title" id="store-access-title">Tienda · {{ storeId() }}</h1></div>
          <form class="panel stack" (ngSubmit)="unlock()">
            <h2>Código de acceso</h2>
            <p id="store-access-help">{{ savedCodeRejected()
              ? 'El código guardado ya no es válido. Solicita a la tienda su código actual.'
              : 'Ingresa el código que te compartió la tienda para consultar su clasificación.' }}</p>
            <div class="field">
              <label for="standings-code">Código de acceso</label>
              <input pInputText id="standings-code" name="code" [(ngModel)]="code" required maxlength="32" autocomplete="off"
                autocapitalize="characters" [disabled]="busy()" aria-describedby="store-access-help" />
            </div>
            @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
            <div class="row">
              <p-button type="submit" [loading]="busy()" [disabled]="!code.trim()" [label]="busy() ? 'Verificando…' : 'Ver tabla'" />
              <a pButton outlined routerLink="/">Volver al directorio</a>
            </div>
          </form>
        </section>
      } @else if (error()) { <div class="panel stack"><p class="error" role="alert">{{ error() }}</p>
        <a pButton outlined [routerLink]="support ? '/superadmin' : '/'">{{ support ? 'Volver al panel' : 'Volver al directorio' }}</a></div>
      } @else if (view(); as data) {
        <div><p class="eyebrow">{{ support ? 'Soporte · ' : 'Clasificación · ' }}{{ data.store.city }}</p>
          <h1 class="page-title">{{ data.store.name }}</h1><p class="subtitle">Resultados y posiciones por torneo.</p></div>
        @if (data.tournaments.length) {
          <section class="panel stack" aria-label="Clasificación">
            <div class="form-grid">
              <div class="field">
                <label for="standing-tournament">Torneo</label>
                <p-select inputId="standing-tournament" [options]="tournamentOptions()" optionLabel="label" optionValue="index"
                  [ngModel]="selected()" (ngModelChange)="selected.set($event)" appendTo="body" />
              </div>
              @if (data.tournaments[selected()].players.length) {
                <div class="field">
                  <label for="player-search">Buscar jugador</label>
                  <input pInputText id="player-search" type="search" (input)="filter($event)"
                    [value]="search()" placeholder="Nombre del jugador" />
                </div>
              }
            </div>
            @if (data.tournaments[selected()].players.length) {
              <section class="podium" aria-labelledby="podium-title">
                <h2 id="podium-title"><i class="pi pi-trophy" aria-hidden="true"></i> Podio del torneo</h2>
                <ol class="podium-places">
                  @for (player of podium(); track player.position) {
                    <li class="podium-place" [attr.data-place]="player.position">
                      <span class="rank">{{ player.position }}</span>
                      <span class="medal">{{ medals[player.position - 1] }}</span>
                      <strong>{{ player.name }}</strong>
                      <span class="podium-points">{{ player.points }} pts</span>
                    </li>
                  }
                </ol>
              </section>
              <p class="swipe-hint" id="standings-swipe-hint">Desliza la tabla para ver más estadísticas <span aria-hidden="true">→</span></p>
              <div class="table-wrap">
                <p-table [value]="players()" [scrollable]="true" [stripedRows]="true" sortField="position" [sortOrder]="1"
                  [tableStyle]="{ 'min-width': '38rem' }"
                  [pt]="{ tableContainer: { role: 'region', 'aria-label': 'Resultados', 'aria-describedby': 'standings-swipe-hint', tabindex: 0 },
                    table: { 'aria-label': 'Tabla de posiciones' } }">
                  <ng-template #header>
                    <tr>
                      @for (column of columns; track column.key) {
                        <th scope="col" [pSortableColumn]="column.key" [attr.aria-label]="column.label">{{ column.key === 'position' ? '#' : column.label }} <p-sortIcon [field]="column.key" /></th>
                      }
                    </tr>
                  </ng-template>
                  <ng-template #body let-player>
                    <tr>
                      @for (column of columns; track column.key) {
                        <td>
                          @if (column.key === 'position') {
                            @if (player.position <= 3) {
                              <span class="rank table-rank" [attr.data-place]="player.position">#{{ player.position }}</span>
                            } @else {
                              <p-tag [value]="'#' + player.position" severity="secondary" />
                            }
                          } @else {
                            {{ player[column.key] === '' ? '—' : player[column.key] }}
                          }
                        </td>
                      }
                    </tr>
                  </ng-template>
                  <ng-template #emptymessage>
                    <tr><td [attr.colspan]="columns.length">No hay jugadores que coincidan con la búsqueda.</td></tr>
                  </ng-template>
                </p-table>
              </div>
            } @else { <p class="empty">Todavía no hay resultados en este torneo.</p> }
          </section>
        } @else { <p class="empty">Esta tienda todavía no tiene torneos disponibles.</p> }
      } @else { <p role="status">Cargando clasificaciones…</p> }
    </div>
  `,
  styles: `
    .gate { max-width: 520px; }
    .swipe-hint { display: none; color: var(--muted); font-size: .82rem; }
    @media (max-width: 560px) {
      .swipe-hint { display: block; }
      th, td { padding-inline: 6px; overflow-wrap: anywhere; }
      th:nth-child(1) { width: 44px; }
      th:nth-child(2) { width: 130px; }
      th:nth-child(3) { width: 76px; }
    }
    .podium { border: 1px solid var(--line); border-radius: 16px; padding: clamp(12px, 3vw, 24px); background: #f8faff; }
    .podium h2 { text-align: center; margin-bottom: 16px; }
    .podium h2 i { color: #805709; }
    .podium-places { padding: 0; margin: 0; list-style: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: clamp(5px, 2vw, 16px); }
    [data-place="1"] { --metal-ink: #694800; --metal-base: #ffdf7b; --metal-bg: #fff3ca; }
    [data-place="2"] { --metal-ink: #34465f; --metal-base: #dce5f3; --metal-bg: #edf2fa; }
    [data-place="3"] { --metal-ink: #732f14; --metal-base: #f2bb9b; --metal-bg: #fae7db; }
    .podium-place { grid-row: 1; display: grid; justify-items: center; gap: 4px; align-content: start; text-align: center;
      padding: clamp(7px, 2vw, 16px); min-width: 0; border-radius: 13px 13px 5px 5px; background: var(--metal-bg); color: var(--metal-ink); }
    .podium-place[data-place="1"] { grid-column: 2; border-bottom: 36px solid var(--metal-base); }
    .podium-place[data-place="2"] { grid-column: 1; margin-top: 13px; border-bottom: 23px solid var(--metal-base); }
    .podium-place[data-place="3"] { grid-column: 3; margin-top: 23px; border-bottom: 13px solid var(--metal-base); }
    .podium-place strong { font-size: clamp(.78rem, 2.3vw, 1.05rem); overflow-wrap: anywhere; }
    .rank { width: 32px; height: 32px; border-radius: 50%; display: inline-grid; place-items: center;
      font-weight: 800; font-size: .8rem; background: var(--metal-base); color: var(--metal-ink); }
    .medal { font-weight: 800; font-size: .75rem; }
    .podium-points { font-size: .78rem; }
  `
})
export class Standings {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  readonly support = this.route.snapshot.routeConfig?.path?.startsWith('superadmin') ?? false;
  readonly view = signal<StandingsView | null>(null);
  readonly error = signal('');
  readonly storeId = signal('');
  readonly gate = signal(false);
  readonly savedCodeRejected = signal(false);
  readonly busy = signal(false);
  code = '';
  readonly selected = signal(0);
  readonly search = signal('');
  readonly tournamentOptions = computed(() => this.view()?.tournaments.map((tournament, index) => ({
    label: tournament.name + (tournament.active ? '' : ' (inactivo)'), index
  })) ?? []);
  readonly players = computed(() => {
    const query = fold(this.search().trim());
    return this.view()?.tournaments[this.selected()]?.players
      .filter((player) => fold(player.name).includes(query)) ?? [];
  });
  readonly podium = computed(() => this.view()?.tournaments[this.selected()]?.players.slice(0, 3) ?? []);
  readonly medals = ['Oro', 'Plata', 'Bronce'];
  readonly columns: { key: keyof Player; label: string }[] = [
    { key: 'position', label: 'Posición' }, { key: 'name', label: 'Jugador' }, { key: 'points', label: 'Puntos' },
    { key: 'wins', label: 'Victorias' }, { key: 'ties', label: 'Empates' },
    { key: 'losses', label: 'Derrotas' }
  ];
  private revision = 0;

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => this.openStore(params.get('id') ?? ''));
  }

  private openStore(id: string) {
    this.revision++;
    this.storeId.set(id);
    this.view.set(null);
    this.error.set('');
    this.savedCodeRejected.set(false);
    this.busy.set(false);
    this.code = '';
    this.search.set('');
    this.selected.set(0);
    const info = this.router.currentNavigation()?.extras.info;
    if (!this.support && this.api.currentUser() && typeof info === 'object' && info && 'storeId' in info && info.storeId === id
        && 'code' in info && typeof info.code === 'string') {
      this.gate.set(false);
      void this.load(info.code, 'preview');
      return;
    }
    const savedCode = this.support ? null : sessionStorage.getItem(storeCode(id));
    this.gate.set(!this.support && !savedCode);
    if (this.support || savedCode) void this.load(savedCode ?? '', 'saved');
  }

  unlock() {
    const code = this.code.trim();
    if (!this.busy() && code) void this.load(code, 'entered');
  }

  private async load(code: string, source: 'saved' | 'entered' | 'preview') {
    const id = this.storeId();
    const pathId = encodeURIComponent(id);
    const revision = this.revision;
    this.busy.set(true);
    this.error.set('');
    try {
      const view = this.support
        ? await this.api.request<StandingsView>('GET', '/superadmin/stores/' + pathId + '/standings')
        : await this.api.request<StandingsView>('POST', '/stores/' + pathId + '/standings', { code });
      if (revision !== this.revision) return;
      if (!this.support && source !== 'preview') sessionStorage.setItem(storeCode(id), code);
      this.view.set(view);
      const tournamentId = this.route.snapshot.queryParamMap.get('torneo');
      this.selected.set(Math.max(0, view.tournaments.findIndex((tournament) => tournament.id === tournamentId)));
      this.gate.set(false);
    } catch (error) {
      if (revision !== this.revision) return;
      if (!this.support && source === 'saved' && error instanceof HttpErrorResponse && error.status === 403) {
        if (sessionStorage.getItem(storeCode(id)) === code) sessionStorage.removeItem(storeCode(id));
        this.savedCodeRejected.set(true);
        this.gate.set(true);
      } else {
        this.error.set(errorText(error));
        if (!this.support && source !== 'entered') {
          if (source === 'saved') this.code = code;
          this.gate.set(true);
        }
      }
    } finally {
      if (revision === this.revision) this.busy.set(false);
    }
  }

  filter(event: Event) {
    this.search.set((event.target as HTMLInputElement).value);
  }
}
