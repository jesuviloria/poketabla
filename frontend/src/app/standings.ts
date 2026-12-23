import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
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
  imports: [FormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatInputModule, MatSortModule, MatTableModule, MatTabsModule],
  template: `
    <div class="wrap page">
      <a mat-button [routerLink]="support ? '/superadmin' : '/'">← {{ support ? 'Administración general' : 'Tiendas' }}</a>
      @if (gate()) {
        <section class="gate stack" aria-labelledby="store-access-title">
          <div><p class="eyebrow">Clasificación privada</p><h1 class="page-title" id="store-access-title">Tienda · {{ storeId() }}</h1></div>
          <form class="panel stack" (ngSubmit)="unlock()">
            <h2>Código de acceso</h2>
            <p id="store-access-help">{{ savedCodeRejected()
              ? 'El código guardado ya no es válido. Solicita a la tienda su código actual.'
              : 'Ingresa el código que te compartió la tienda para consultar su clasificación.' }}</p>
            <mat-form-field appearance="outline">
              <mat-label>Código de acceso</mat-label>
              <input matInput name="code" [(ngModel)]="code" required maxlength="32" autocomplete="off"
                autocapitalize="characters" [disabled]="busy()" aria-describedby="store-access-help" />
            </mat-form-field>
            @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
            <div class="row">
              <button mat-flat-button [disabled]="busy() || !code.trim()">{{ busy() ? 'Verificando…' : 'Ver tabla' }}</button>
              <a mat-stroked-button routerLink="/">Volver al directorio</a>
            </div>
          </form>
        </section>
      } @else if (error()) { <div class="panel stack"><p class="error" role="alert">{{ error() }}</p>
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
  styles: `.gate { max-width: 520px; } table { min-width: 760px; } .no-results { padding: 22px 12px; }`
})
export class Standings {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(Api);
  private readonly sort = viewChild(MatSort);
  readonly support = this.route.snapshot.routeConfig?.path?.startsWith('superadmin') ?? false;
  readonly storeId = signal('');
  readonly view = signal<StandingsView | null>(null);
  readonly gate = signal(false);
  readonly savedCodeRejected = signal(false);
  readonly busy = signal(false);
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
  code = '';
  private revision = 0;

  constructor() {
    this.table.filterPredicate = (player, query) => fold([player.name, player.popId, player.category].join(' ')).includes(query);
    effect(() => { this.table.sort = this.sort() ?? null; });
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
    this.table.filter = '';
    this.select(0);
    const savedCode = this.support ? null : sessionStorage.getItem(storeCode(id));
    this.gate.set(!this.support && !savedCode);
    if (this.support || savedCode) void this.load(savedCode ?? '', Boolean(savedCode));
  }

  unlock() {
    const code = this.code.trim();
    if (!this.busy() && code) void this.load(code, false);
  }

  private async load(code: string, fromStorage: boolean) {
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
      if (!this.support) sessionStorage.setItem(storeCode(id), code);
      this.view.set(view);
      this.select(0);
      this.gate.set(false);
    } catch (error) {
      if (revision !== this.revision) return;
      if (!this.support && fromStorage && error instanceof HttpErrorResponse && error.status === 403) {
        if (sessionStorage.getItem(storeCode(id)) === code) sessionStorage.removeItem(storeCode(id));
        this.savedCodeRejected.set(true);
        this.gate.set(true);
      } else {
        this.error.set(errorText(error));
        if (!this.support && fromStorage) {
          this.code = code;
          this.gate.set(true);
        }
      }
    } finally {
      if (revision === this.revision) this.busy.set(false);
    }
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
