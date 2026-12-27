import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorText } from '../../core/http-error';
import { Player, StandingsView, Store } from '../../core/models';
import { savedStoreCode } from '../../core/store-code';
import { buildLeagueStandings } from '../../shared/league-standings';
import { fold } from '../../shared/normalize-text';
import { playerHistory } from '../../shared/player-history';
import { downloadPng } from '../../shared/png-download';
import { Podium } from '../../shared/podium/podium';
import { renderStandingsCard } from '../../shared/standings-card';
import { StoreAccessForm } from '../../shared/store-access/store-access-form';
import { copyStoreLink } from '../../shared/store-link';
import { locationLabel } from '../../shared/store-location';
import { StoreQr } from '../../shared/store-qr';
import { tournamentsInArchiveView } from '../../shared/tournament-archive';

@Component({
  imports: [DatePipe, RouterLink, FormsModule, ButtonModule, DialogModule, InputTextModule, SelectModule, TableModule, TagModule,
    StoreAccessForm, Podium, StoreQr],
  template: `
    <div class="wrap page">
      <a pButton variant="text" [routerLink]="support ? '/superadmin' : '/'">← {{ support ? 'Administración general' : 'Tiendas' }}</a>
      @if (error()) { <div class="panel stack"><p class="error" role="alert">{{ error() }}</p>
        <div class="row">
          @if (retryable()) { <p-button label="Reintentar" (onClick)="loadStore()" /> }
          <a pButton outlined [routerLink]="support ? '/superadmin' : '/'">{{ support ? 'Volver al panel' : 'Volver al directorio' }}</a>
        </div></div>
      } @else if (locked()) {
        <section class="panel stack access-panel" aria-labelledby="access-title">
          @if (storeName()) { <p class="eyebrow">{{ storeName() }}</p> }
          <h1 id="access-title" class="page-title">Ingresa el código</h1>
          <p id="store-access-help">{{ accessMessage() || 'Ingresa el código que te compartió la tienda para consultar su clasificación.' }}</p>
          <pt-store-access-form [storeId]="id()" ariaDescribedBy="store-access-help"
            (unlocked)="show($event)" (storeUnavailable)="showUnavailable($event)" />
          <a pButton variant="text" routerLink="/">Volver al directorio</a>
        </section>
      } @else if (view(); as data) {
        <div><p class="eyebrow break-word">{{ support ? 'Soporte · ' : 'Clasificación · ' }}{{ locationLabel(data.store) }}</p>
          <h1 class="page-title">{{ data.store.name }}</h1>
          @if (data.store.place) { <p class="subtitle break-word">{{ data.store.place }}</p> }
          <p class="subtitle">Resultados y posiciones por torneo.</p>
        </div>
        @if (!support) {
          <div class="row">
            <p-button label="Copiar enlace" icon="pi pi-link" [outlined]="true" (onClick)="copyLink(data.store.id)" />
            <pt-store-qr [storeId]="data.store.id" />
            @if (hasResults()) {
              <p-button label="Descargar imagen" icon="pi pi-image" [outlined]="true" (onClick)="downloadImage()" />
            }
          </div>
        }
        @if (hasArchive()) {
          <div class="row" role="group" aria-label="Filtrar clasificaciones">
            <button pButton type="button" [outlined]="archiveView()" [attr.aria-pressed]="!archiveView()"
              (click)="changeArchiveView(false)">Activos</button>
            <button pButton type="button" [outlined]="!archiveView()" [attr.aria-pressed]="archiveView()"
              (click)="changeArchiveView(true)">Archivo histórico</button>
          </div>
        }
        @if (visibleTournaments().length) {
          <div class="form-grid">
            <div class="field">
              <label for="standing-season">Temporada</label>
              <p-select inputId="standing-season" [options]="seasonOptions()" optionLabel="label" optionValue="value"
                [ngModel]="season()" (ngModelChange)="changeSeason($event)" appendTo="body" />
            </div>
            <div class="field">
              <label for="standing-tournament">Clasificación</label>
              <p-select inputId="standing-tournament" [options]="tournamentOptions()" optionLabel="label" optionValue="index"
                [ngModel]="selected()" (ngModelChange)="select($event)" appendTo="body" />
            </div>
          </div>
        }
        @if (showLeague()) {
          <section class="panel stack" aria-labelledby="league-title">
            <h2 id="league-title">Ranking acumulado de liga</h2>
            <p class="subtitle">{{ season() || 'Sin temporada' }} · Puntos sumados entre las fechas de esta temporada en la vista actual.</p>
            @if (leaguePlayers().length) {
              <pt-podium title="Podio de la liga" [players]="leaguePodium()" (playerSelected)="openProfile($event)" />
              <div class="table-wrap">
                <p-table [value]="leaguePlayers()" [stripedRows]="true" [scrollable]="true"
                  [tableStyle]="{ 'min-width': '42rem' }"
                  [pt]="{ tableContainer: { role: 'region', 'aria-label': 'Ranking acumulado de liga', tabindex: 0 } }">
                  <ng-template #header>
                    <tr><th scope="col">Posición</th><th scope="col">Jugador</th><th scope="col">Puntos</th>
                      <th scope="col">Fechas</th><th scope="col">V-D-E</th><th scope="col">Puntos por fecha</th></tr>
                  </ng-template>
                  <ng-template #body let-player>
                    <tr><td>{{ player.position }}</td>
                      <td><button type="button" class="player-profile-link" aria-haspopup="dialog"
                        (click)="openProfile(player)">{{ player.name }}</button></td>
                      <td>{{ player.points }}</td><td>{{ player.tournamentsPlayed }}</td>
                      <td>{{ player.wins }}–{{ player.losses }}–{{ player.ties }}</td>
                      <td>
                        @for (entry of player.breakdown; track entry.tournamentId) {
                          <div><button type="button" class="player-profile-link" (click)="selectDate(entry.tournamentId)">
                            {{ entry.tournamentName }}</button>
                            @if (entry.date) { · {{ entry.date | date:'mediumDate' }} }
                            · #{{ entry.rank }} · {{ entry.points }} pts</div>
                        }
                      </td>
                    </tr>
                  </ng-template>
                </p-table>
              </div>
            } @else { <p class="empty">Todavía no hay resultados para acumular en esta temporada.</p> }
          </section>
        } @else if (selectedTournament(); as tournament) {
          <section class="panel stack" aria-label="Clasificación">
            @if (tournament.season || tournament.date) {
              <div class="row">
                @if (tournament.season) { <p-tag class="break-word" severity="info" [value]="tournament.season" /> }
                @if (tournament.date) { <time [attr.datetime]="tournament.date">{{ tournament.date | date:'mediumDate' }}</time> }
              </div>
            }
            <div class="form-grid">
              @if (tournament.players.length) {
                <div class="field">
                  <label for="player-search">Buscar jugador</label>
                  <input pInputText id="player-search" type="search" (input)="filter($event)"
                    [value]="search()" placeholder="Nombre del jugador" />
                </div>
              }
            </div>
            @if (tournament.players.length) {
              @if (podium().length) { <pt-podium [players]="podium()" (playerSelected)="openProfile($event)" /> }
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
                          } @else if (column.key === 'name') {
                            <button type="button" class="player-profile-link" aria-haspopup="dialog"
                              (click)="openProfile(player)">{{ player.name }}</button>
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
        } @else {
          <p class="empty">{{ archiveView() ? 'No hay torneos en el archivo.' : 'Esta tienda todavía no tiene torneos activos disponibles.' }}</p>
        }
      } @else { <p role="status">Cargando clasificaciones…</p> }
      <p-dialog header="Perfil del jugador" [modal]="true" [visible]="profile() !== null" (visibleChange)="!$event && closeProfile()"
        [style]="{ width: 'min(92vw, 52rem)' }" closeAriaLabel="Cerrar perfil">
        @if (profile(); as player) {
          <div class="stack">
            <div>
              <h2 class="break-word">{{ player.playerName }}</h2>
              @if (player.playerId) { <p class="subtitle break-word">POP ID: {{ player.playerId }}</p> }
            </div>
            <dl class="profile-stats">
              <div><dt>Torneos</dt><dd>{{ player.tournamentsPlayed }}</dd></div>
              <div><dt>Puntos totales</dt><dd>{{ player.totalPoints }}</dd></div>
              <div><dt>Podios</dt><dd>{{ player.podiums }}</dd></div>
              <div><dt>Winrate</dt><dd>{{ player.winRate }}%</dd></div>
              <div><dt>W-L-T</dt><dd>{{ player.wins }}–{{ player.losses }}–{{ player.ties }}</dd></div>
            </dl>
            <h3 id="player-history-heading">Historial en esta tienda</h3>
            @if (player.history.length) {
              <div class="profile-history" role="region" aria-labelledby="player-history-heading" tabindex="0">
                <table aria-labelledby="player-history-heading">
                  <thead>
                    <tr><th scope="col">Torneo</th><th scope="col">Fecha</th><th scope="col">Posición</th>
                      <th scope="col">Puntos</th><th scope="col">W-L-T</th></tr>
                  </thead>
                  <tbody>
                    @for (entry of player.history; track entry.tournamentId) {
                      <tr>
                        <td class="break-word">{{ entry.tournamentName }}
                          @if (entry.season) { <div><p-tag severity="info" [value]="entry.season" /></div> }
                          @if (entry.archived) { <div><p-tag severity="secondary" value="Archivado" /></div> }
                        </td>
                        <td>{{ entry.date ? (entry.date | date:'mediumDate') : '—' }}</td>
                        <td>#{{ entry.rank }}</td><td>{{ entry.points }}</td>
                        <td>{{ entry.wins }}–{{ entry.losses }}–{{ entry.ties }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            } @else { <p class="empty">No hay resultados de este jugador en la tienda.</p> }
          </div>
        }
      </p-dialog>
    </div>
  `,
  styles: `
    .access-panel { max-width: 520px; }
    .access-panel a { justify-self: start; }
    .swipe-hint { display: none; color: var(--muted); font-size: .82rem; }
    .profile-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(6rem, 1fr)); gap: 12px; margin: 0; }
    .profile-stats div { border: 1px solid var(--line); border-radius: 10px; padding: 10px; }
    .profile-stats dt { color: var(--muted); font-size: .82rem; }
    .profile-stats dd { margin: 4px 0 0; font-size: 1.2rem; font-weight: 700; }
    .profile-history { overflow: auto; }
    .profile-history table { border-collapse: collapse; min-width: 31rem; width: 100%; }
    .profile-history :is(th, td) { text-align: start; padding: 8px; border-bottom: 1px solid var(--line); }
    .profile-history td:not(:first-child) { white-space: nowrap; }
    @media (max-width: 940px) { .swipe-hint { display: block; } }
    @media (max-width: 560px) {
      th, td { padding-inline: 6px; overflow-wrap: anywhere; }
      th:nth-child(1) { width: 44px; }
      th:nth-child(2) { width: 130px; }
      th:nth-child(3) { width: 76px; white-space: nowrap; }
    }
  `
})
export class Standings {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly messages = inject(MessageService);
  private loadVersion = 0;
  private previewCode = '';
  readonly support = this.route.snapshot.routeConfig?.path?.startsWith('superadmin') ?? false;
  readonly view = signal<StandingsView | null>(null);
  readonly profile = signal<ReturnType<typeof playerHistory> | null>(null);
  readonly error = signal('');
  readonly retryable = signal(false);
  readonly id = signal('');
  readonly locked = signal(false);
  readonly accessMessage = signal('');
  readonly storeName = signal('');
  readonly selected = signal(0);
  readonly season = signal('');
  readonly archiveView = signal(false);
  readonly hasArchive = computed(() => this.view()?.tournaments.some((tournament) => tournament.archived === true) ?? false);
  readonly visibleTournaments = computed(() => tournamentsInArchiveView(this.view()?.tournaments ?? [], this.archiveView()));
  readonly seasonOptions = computed(() => [...new Set(this.visibleTournaments().map((t) => t.season ?? ''))]
    .map((value) => ({ value, label: value || 'Sin temporada' })));
  readonly seasonTournaments = computed(() => this.visibleTournaments().filter((t) => (t.season ?? '') === this.season()));
  readonly selectedTournament = computed(() => this.seasonTournaments()[this.selected()]);
  readonly showLeague = computed(() => this.selected() === -1 && this.seasonTournaments().length > 0);
  readonly leaguePlayers = computed(() => this.showLeague() ? buildLeagueStandings(this.seasonTournaments()) : []);
  readonly leaguePodium = computed(() => this.leaguePlayers().slice(0, 3));
  readonly hasResults = computed(() => Boolean(this.selectedTournament()?.players.length));
  readonly search = signal('');
  readonly locationLabel = locationLabel;
  readonly tournamentOptions = computed(() => [
    { label: 'Ranking acumulado de liga', index: -1 },
    ...this.seasonTournaments().map((tournament, index) => ({
      label: [tournament.name, tournament.date].filter(Boolean).join(' · ') + (tournament.active ? '' : ' (inactivo)'), index
    }))
  ]);
  readonly players = computed(() => {
    const query = fold(this.search().trim());
    return this.selectedTournament()?.players
      .filter((player) => fold(player.name).includes(query)) ?? [];
  });
  readonly podium = computed(() => this.selectedTournament()?.players.filter((player) => player.position <= 3).slice(0, 3) ?? []);
  readonly columns: { key: keyof Player; label: string }[] = [
    { key: 'position', label: 'Posición' }, { key: 'name', label: 'Jugador' }, { key: 'points', label: 'Puntos' },
    { key: 'wins', label: 'Victorias' }, { key: 'ties', label: 'Empates' },
    { key: 'losses', label: 'Derrotas' }
  ];

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.id.set(params.get('id') ?? params.get('slug') ?? '');
      const info = this.router.currentNavigation()?.extras.info;
      this.previewCode = !this.support && this.auth.currentUser() && info && typeof info === 'object'
        && 'storeId' in info && info.storeId === this.id() && 'code' in info && typeof info.code === 'string'
        ? info.code : '';
      const prefetched = info && typeof info === 'object' && 'store' in info ? info as StandingsView : undefined;
      void this.loadStore(prefetched);
    });
  }

  async loadStore(prefetched?: StandingsView) {
    const id = this.id();
    const version = ++this.loadVersion;
    this.closeProfile();
    this.view.set(null);
    this.error.set('');
    this.retryable.set(false);
    this.locked.set(false);
    this.accessMessage.set('');
    this.storeName.set('');
    this.archiveView.set(false);
    this.setSearch('');
    this.select(0);
    if (this.support) {
      try {
        const view = await this.api.request<StandingsView>('GET', '/superadmin/stores/' + encodeURIComponent(id) + '/standings');
        if (version === this.loadVersion) this.show(view);
      } catch (error) {
        if (version === this.loadVersion) this.error.set(errorText(error));
      }
      return;
    }
    if (prefetched?.store?.id === id) {
      this.show(prefetched);
      return;
    }
    const preview = this.previewCode;
    const code = preview || savedStoreCode(id);
    if (!code) {
      await this.promptForCode(id, version);
      return;
    }

    try {
      const view = await this.api.storeStandings(id, code);
      if (version === this.loadVersion) this.show(view);
    } catch (error) {
      if (version !== this.loadVersion) return;
      if (error instanceof HttpErrorResponse && error.status === 403) {
        this.previewCode = '';
        this.accessMessage.set(preview
          ? errorText(error)
          : 'El código guardado ya no es válido. Solicita a la tienda su código actual.');
        await this.promptForCode(id, version);
      } else {
        this.retryable.set(!(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500);
        this.error.set(errorText(error));
      }
    }
  }

  private async promptForCode(id: string, version: number) {
    this.locked.set(true);
    const stores = await this.api.request<Store[]>('GET', '/stores').catch(() => []);
    if (version === this.loadVersion) this.storeName.set(stores.find((store) => store.id === id)?.name ?? '');
  }

  show(view: StandingsView) {
    if (view.store.id !== this.id()) return;
    this.locked.set(false);
    this.view.set(view);
    const tournamentId = this.route.snapshot.queryParamMap.get('torneo');
    const requested = view.tournaments.find((tournament) => tournament.id === tournamentId);
    this.archiveView.set(requested?.archived === true);
    this.changeSeason(requested ? requested.season ?? '' : this.seasonOptions()[0]?.value ?? '');
    this.selectDate(tournamentId);
  }

  changeArchiveView(archive: boolean) {
    if (archive === this.archiveView()) return;
    this.archiveView.set(archive);
    this.setSearch('');
    this.changeSeason(this.seasonOptions()[0]?.value ?? '');
  }

  changeSeason(season: string) {
    this.season.set(season);
    this.setSearch('');
    this.select(0);
  }

  selectDate(tournamentId: string | null) {
    const index = this.seasonTournaments().findIndex((tournament) => tournament.id === tournamentId);
    if (index >= 0) this.select(index);
  }

  openProfile(player: Player) {
    const view = this.view();
    if (view) this.profile.set(playerHistory(view.tournaments, player));
  }

  closeProfile() {
    this.profile.set(null);
  }

  async copyLink(storeId: string) {
    const copied = await copyStoreLink(storeId);
    if (this.view()?.store.id === storeId) {
      this.messages.add({ severity: copied ? 'success' : 'error', summary: copied ? 'Enlace copiado' : 'No se pudo copiar el enlace.', life: 3000 });
    }
  }

  downloadImage() {
    const store = this.view()?.store;
    const tournament = this.selectedTournament();
    if (!store || !tournament?.players.length) return;
    try {
      const canvas = document.createElement('canvas');
      if (!renderStandingsCard(canvas, store.name, tournament)) throw new Error();
      downloadPng(canvas.toDataURL('image/png'), 'clasificacion-' + store.id + '.png');
    } catch {
      this.messages.add({ severity: 'error', summary: 'No se pudo generar la imagen.', life: 3000 });
    }
  }

  showUnavailable(message: string) {
    this.locked.set(false);
    this.error.set(message);
  }

  select(index: number) {
    if (!this.support && index !== this.selected()) this.setSearch('');
    this.selected.set(index);
  }

  filter(event: Event) {
    this.setSearch((event.target as HTMLInputElement).value);
  }

  private setSearch(value: string) {
    this.search.set(value);
  }
}
