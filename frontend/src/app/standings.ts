import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Api, errorText, fold, Player, savedStoreCode, StandingsView, Store } from './api';
import { StoreAccessForm } from './directory';

@Component({
  imports: [RouterLink, MatButtonModule, MatFormFieldModule, MatInputModule, MatSortModule, MatTableModule, MatTabsModule, StoreAccessForm],
  template: `
    <div class="wrap page">
      <a mat-button [routerLink]="support ? '/superadmin' : '/'">← {{ support ? 'Administración general' : 'Tiendas' }}</a>
      @if (error()) { <div class="panel stack"><p class="error" role="alert">{{ error() }}</p>
        <div class="row">
          @if (retryable()) { <button mat-flat-button type="button" (click)="loadPlayer()">Reintentar</button> }
          <a mat-stroked-button [routerLink]="support ? '/superadmin' : '/'">{{ support ? 'Volver al panel' : 'Volver al directorio' }}</a>
        </div></div>
      } @else if (locked()) {
        <section class="panel stack access-panel" aria-labelledby="access-title">
          @if (storeName()) { <p class="eyebrow">{{ storeName() }}</p> }
          <h1 id="access-title" class="page-title">Ingresa el código</h1>
          <p>Usa el código que te compartió la tienda para consultar sus clasificaciones.</p>
          <pt-store-access-form [storeId]="id()" (unlocked)="show($event)" (storeUnavailable)="showUnavailable($event)" />
          <a mat-button routerLink="/">Volver al directorio</a>
        </section>
      } @else if (view(); as data) {
        <div><p class="eyebrow">{{ support ? 'Soporte · ' : 'Clasificación · ' }}{{ data.store.city }}</p>
          <h1 class="page-title">{{ data.store.name }}</h1><p class="subtitle">Resultados y posiciones por torneo.</p></div>
        @if (data.tournaments.length) {
          <section class="panel stack standings-panel" aria-label="Clasificación">
            <mat-tab-group [selectedIndex]="selected()" (selectedIndexChange)="select($event)" aria-label="Torneos">
              @for (tournament of data.tournaments; track tournament.id) {
                <mat-tab [label]="tournament.name + (tournament.active ? '' : ' (inactivo)')" />
              }
            </mat-tab-group>
            @if (data.tournaments[selected()].players.length) {
              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="player-search">
                <mat-label>Buscar jugador</mat-label>
                <input matInput (input)="filter($event)" [value]="search()" placeholder="Nombre, POP ID o categoría" />
              </mat-form-field>
              <p class="scroll-hint">Desplaza la tabla para ver los puntos y más resultados.</p>
              <div class="scroll" tabindex="0" role="region" aria-label="Tabla de posiciones desplazable">
                <table mat-table [dataSource]="table" matSort matSortActive="position" matSortDirection="asc" aria-label="Tabla de posiciones">
                  @for (column of columns; track column.key) {
                    <ng-container [matColumnDef]="column.key">
                      <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ column.label }}</th>
                      <td mat-cell *matCellDef="let player">{{ player[column.key] === '' ? '—' : player[column.key] }}</td>
                    </ng-container>
                  }
                  <tr mat-header-row *matHeaderRowDef="columnKeys"></tr>
                  <tr mat-row *matRowDef="let row; columns: columnKeys;"></tr>
                  <tr *matNoDataRow><td [attr.colspan]="columnKeys.length" class="no-results">No hay jugadores que coincidan con la búsqueda.</td></tr>
                </table>
              </div>
            } @else { <p class="empty">Todavía no hay resultados en este torneo.</p> }
          </section>
        } @else { <p class="empty">Esta tienda todavía no tiene torneos disponibles.</p> }
      } @else { <p role="status">Cargando clasificaciones…</p> }
    </div>
  `,
  styles: `
    .standings-panel { grid-template-columns: minmax(0, 1fr); }
    .access-panel { max-width: 520px; }
    .access-panel a { justify-self: start; }
    .player-search { width: min(100%, 360px); }
    .scroll-hint { display: none; color: var(--muted); font-size: .875rem; }
    table { min-width: 760px; }
    .no-results { padding: 22px 12px; }
    @media (max-width: 940px) { .scroll-hint { display: block; } }
  `
})
export class Standings {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(Api);
  private readonly sort = viewChild(MatSort);
  private loadVersion = 0;
  readonly support = this.route.snapshot.routeConfig?.path?.startsWith('superadmin') ?? false;
  readonly view = signal<StandingsView | null>(null);
  readonly error = signal('');
  readonly retryable = signal(false);
  readonly id = signal('');
  readonly locked = signal(false);
  readonly storeName = signal('');
  readonly selected = signal(0);
  readonly search = signal('');
  readonly table = new MatTableDataSource<Player>([]);
  readonly columns: { key: keyof Player; label: string }[] = [
    { key: 'position', label: 'Posición' }, { key: 'name', label: 'Jugador' }, { key: 'popId', label: 'POP ID' },
    { key: 'category', label: 'Categoría' }, { key: 'wins', label: 'Victorias' }, { key: 'ties', label: 'Empates' },
    { key: 'losses', label: 'Derrotas' }, { key: 'points', label: 'Puntos' }
  ];
  readonly columnKeys = this.columns.map((column) => column.key);

  constructor() {
    this.table.filterPredicate = (player, query) => fold([player.name, player.popId, player.category].join(' ')).includes(query);
    effect(() => { this.table.sort = this.sort() ?? null; });
    if (this.support) {
      void this.loadSupport(this.route.snapshot.paramMap.get('id') ?? '');
    } else {
      this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
        this.id.set(params.get('id') ?? params.get('slug') ?? '');
        const view = this.router.currentNavigation()?.extras.info as StandingsView | undefined;
        void this.loadPlayer(view);
      });
    }
  }

  private async loadSupport(id: string) {
    try {
      this.show(await this.api.request<StandingsView>('GET', '/superadmin/stores/' + id + '/standings'));
    } catch (error) { this.error.set(errorText(error)); }
  }

  async loadPlayer(prefetched?: StandingsView) {
    const id = this.id();
    const version = ++this.loadVersion;
    this.view.set(null);
    this.error.set('');
    this.retryable.set(false);
    this.locked.set(false);
    this.storeName.set('');
    this.setSearch('');
    if (prefetched?.store.id === id) {
      this.show(prefetched);
      return;
    }
    const code = savedStoreCode(id);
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
    if (!this.support && view.store.id !== this.id()) return;
    this.locked.set(false);
    this.view.set(view);
    this.select(0);
  }

  showUnavailable(message: string) {
    this.locked.set(false);
    this.error.set(message);
  }

  select(index: number) {
    if (!this.support && index !== this.selected()) this.setSearch('');
    this.selected.set(index);
    this.table.data = this.view()?.tournaments[index]?.players ?? [];
  }

  filter(event: Event) {
    this.setSearch((event.target as HTMLInputElement).value);
  }

  private setSearch(value: string) {
    this.search.set(value);
    this.table.filter = fold(value);
  }
}
