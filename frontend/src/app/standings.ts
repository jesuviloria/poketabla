import { Component, effect, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Api, errorText, Player, StandingsView, storeCode } from './api';

const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

@Component({
  imports: [RouterLink, MatButtonModule, MatFormFieldModule, MatInputModule, MatSortModule, MatTableModule, MatTabsModule],
  template: `
    <div class="wrap page">
      <a mat-button [routerLink]="support ? '/superadmin' : '/'">← {{ support ? 'Administración general' : 'Tiendas' }}</a>
      @if (error()) { <div class="panel stack"><p class="error" role="alert">{{ error() }}</p>
        <a mat-stroked-button [routerLink]="support ? '/superadmin' : '/'">{{ support ? 'Volver al panel' : 'Volver al directorio' }}</a></div>
      } @else if (view(); as data) {
        <div><p class="eyebrow">{{ support ? 'Soporte · ' : 'Clasificación · ' }}{{ data.store.city }}</p>
          <h1 class="page-title">{{ data.store.name }}</h1><p class="subtitle">Resultados y posiciones por torneo.</p></div>
        @if (data.tournaments.length) {
          <section class="panel stack" aria-label="Clasificación">
            <mat-tab-group [selectedIndex]="selected()" (selectedIndexChange)="select($event)" aria-label="Torneos">
              @for (tournament of data.tournaments; track tournament.id) {
                <mat-tab [label]="tournament.name + (tournament.active ? '' : ' (inactivo)')" />
              }
            </mat-tab-group>
            @if (data.tournaments[selected()].players.length) {
              <div class="scroll">
                <mat-form-field appearance="outline">
                  <mat-label>Buscar jugador</mat-label>
                  <input matInput (input)="filter($event)" [value]="search()" placeholder="Nombre, POP ID o categoría" />
                </mat-form-field>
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
  styles: `table { min-width: 760px; } .no-results { padding: 22px 12px; }`
})
export class Standings {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(Api);
  private readonly sort = viewChild(MatSort);
  readonly support = this.route.snapshot.routeConfig?.path?.startsWith('superadmin') ?? false;
  readonly view = signal<StandingsView | null>(null);
  readonly error = signal('');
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
    void this.load(this.route.snapshot.paramMap.get('id') ?? '');
  }

  private async load(id: string) {
    const code = sessionStorage.getItem(storeCode(id));
    if (!this.support && !code) {
      this.error.set('Necesitas el código de acceso de la tienda para consultar sus tablas.');
      return;
    }
    try {
      const view = this.support
        ? await this.api.request<StandingsView>('GET', '/superadmin/stores/' + id + '/standings')
        : await this.api.request<StandingsView>('POST', '/stores/' + id + '/standings', { code });
      this.view.set(view);
      const tournamentId = this.route.snapshot.queryParamMap.get('torneo');
      this.select(Math.max(0, view.tournaments.findIndex(tournament => tournament.id === tournamentId)));
    } catch (error) { this.error.set(errorText(error)); }
  }

  select(index: number) {
    this.selected.set(index);
    this.table.data = this.view()?.tournaments[index]?.players ?? [];
  }

  filter(event: Event) {
    const value = (event.target as HTMLInputElement).value;
    this.search.set(value);
    this.table.filter = fold(value.trim());
  }
}
