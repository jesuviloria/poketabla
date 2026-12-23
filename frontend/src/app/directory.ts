import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
import { Api, errorText, fold, savedStoreCode, saveStoreCode, StandingsView, Store } from './api';

@Component({
  selector: 'pt-store-access-form',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `
    <form class="stack" (ngSubmit)="unlock()" [attr.aria-busy]="busy()">
      <mat-form-field appearance="outline">
        <mat-label>Código de acceso</mat-label>
        <input matInput [ngModel]="code()" (ngModelChange)="edit($event)" name="code" required maxlength="32"
          autocomplete="off" autocapitalize="characters" spellcheck="false" [readonly]="busy()"
          [attr.aria-describedby]="ariaDescribedBy()" />
      </mat-form-field>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="row actions">
        <ng-content />
        <button mat-flat-button type="submit" [disabled]="busy() || !code().trim()">
          {{ busy() ? 'Consultando…' : 'Ver tablas' }}
        </button>
      </div>
    </form>
  `,
  styles: `mat-form-field { width: min(100%, 380px); } .actions { justify-content: flex-end; }`
})
export class StoreAccessForm {
  private readonly api = inject(Api);
  private readonly destroyRef = inject(DestroyRef);
  private revision = 0;
  readonly storeId = input.required<string>();
  readonly ariaDescribedBy = input<string | null>(null);
  readonly unlocked = output<StandingsView>();
  readonly storeUnavailable = output<string>();
  readonly error = signal('');
  readonly busy = signal(false);
  readonly code = signal('');

  ngOnChanges() {
    this.revision++;
    this.code.set('');
    this.error.set('');
    this.busy.set(false);
  }

  edit(value: string) {
    this.code.set(value);
    this.error.set('');
  }

  async unlock() {
    const code = this.code().trim();
    if (this.busy() || !code) return;
    const revision = this.revision;
    const isCurrent = () => !this.destroyRef.destroyed && revision === this.revision;
    this.error.set('');
    this.busy.set(true);
    try {
      const id = this.storeId();
      const view = await this.api.storeStandings(id, code);
      if (!isCurrent()) return;
      saveStoreCode(id, code);
      this.unlocked.emit(view);
    } catch (error) {
      if (!isCurrent()) return;
      const message = errorText(error);
      this.error.set(message);
      if (error instanceof HttpErrorResponse && error.status === 404) this.storeUnavailable.emit(message);
    } finally {
      if (isCurrent()) this.busy.set(false);
    }
  }
}

@Component({
  imports: [MatButtonModule, MatDialogModule, StoreAccessForm],
  template: `
    <h2 mat-dialog-title>Ingresa el código</h2>
    <mat-dialog-content class="stack">
      <p>Solicita a <strong>{{ store.name }}</strong> el código para consultar sus clasificaciones.</p>
      <pt-store-access-form [storeId]="store.id" (unlocked)="ref.close($event)">
        <button mat-button mat-dialog-close type="button">Cancelar</button>
      </pt-store-access-form>
    </mat-dialog-content>
  `
})
class AccessDialog {
  readonly store = inject<Store>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<AccessDialog, StandingsView>);
}

@Component({
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  template: `
    <section class="hero">
      <div class="wrap hero-layout">
        <div>
          <p class="eyebrow">Pokémon TCG · Clasificaciones de torneos</p>
          <h1>Tu próxima partida<br>empieza <em>aquí.</em></h1>
          <p class="hero-copy">Encuentra tu tienda y consulta las posiciones, los resultados y los puntos de tus torneos con el código que te comparta.</p>
          <a mat-flat-button href="#tiendas">Explorar tiendas <span aria-hidden="true">↓</span></a>
        </div>
        <div class="emblem" aria-hidden="true"><div class="ball"><span></span></div></div>
      </div>
    </section>
    <section id="tiendas" class="wrap page">
      <div class="row between">
        <div><p class="eyebrow">Comunidad de juego</p><h2 class="directory-title">Tiendas participantes</h2></div>
        @if (stores(); as entries) { <span class="tag">{{ entries.length }} {{ entries.length === 1 ? 'tienda activa' : 'tiendas activas' }}</span> }
      </div>
      @if (error()) {
        <div class="error row between" role="alert">{{ error() }} <button mat-button (click)="load()">Reintentar</button></div>
      } @else if (stores(); as entries) {
        @if (entries.length) {
          <mat-form-field class="store-search" appearance="outline" subscriptSizing="dynamic">
            <mat-label>Buscar tienda</mat-label>
            <input #storeSearch matInput [value]="search()" (input)="search.set(storeSearch.value)" placeholder="Nombre o ciudad" />
            @if (search()) {
              <button mat-button matSuffix type="button" aria-label="Limpiar búsqueda" (click)="clearSearch()">Limpiar</button>
            }
          </mat-form-field>
        }
        <div class="grid">
          @for (store of filteredStores(); track store.id; let i = $index) {
            <article class="panel stack">
              <div class="row between">
                <span class="store-mark" [attr.data-accent]="i % 3" aria-hidden="true">{{ store.name.slice(0, 2).toUpperCase() }}</span>
                <span class="tag">{{ store.tournamentCount }} {{ store.tournamentCount === 1 ? 'torneo' : 'torneos' }}</span>
              </div>
              <div><h2>{{ store.name }}</h2><p class="subtitle city">{{ store.city }}</p></div>
              <button mat-stroked-button (click)="open(store)">
                {{ hasSavedCode(store.id) ? 'Ver clasificación' : 'Ingresar código' }} <span aria-hidden="true">→</span>
              </button>
            </article>
          } @empty {
            <p class="empty" role="status">{{ entries.length
              ? 'No encontramos tiendas. Prueba con otro nombre o ciudad.'
              : 'Todavía no hay tiendas activas.' }}</p>
          }
        </div>
      } @else { <p role="status">Cargando tiendas…</p> }
    </section>
  `,
  styles: `
    .hero { color: white; background: radial-gradient(ellipse at 85% 35%, #234e9a 0, transparent 54%), #13243f; overflow: hidden; }
    .hero-layout { min-height: 360px; padding-block: 54px; display: grid; grid-template-columns: 1.3fr 1fr; align-items: center; gap: 18px; }
    .hero .eyebrow { color: #a9c8ff; }
    h1 { margin-block: 12px; font-size: clamp(2.7rem, 6vw, 5rem); line-height: .98; letter-spacing: -.065em; }
    h1 em { color: var(--gold); font-style: normal; }
    .hero-copy { color: #d4dff0; max-width: 47ch; margin-bottom: 22px; }
    .hero a { background: var(--gold); color: #17213a; }
    .emblem { width: min(100%, 290px); aspect-ratio: 1; justify-self: center; border-radius: 50%; display: grid; place-items: center; border: 1px solid #ffffff33; box-shadow: 0 0 0 24px #ffffff09, 0 0 0 55px #ffffff09; }
    .ball { width: 75%; aspect-ratio: 1; border: 9px solid #101b2c; border-radius: 50%; background: linear-gradient(#ff706d 47%, #101b2c 47% 53%, #dceafb 53%); display: grid; place-items: center; transform: rotate(-18deg); box-shadow: 0 16px 25px #08142777; }
    .ball span { width: 28%; aspect-ratio: 1; border: 8px solid #101b2c; border-radius: 50%; background: white; box-shadow: inset 0 0 0 5px #dceafb; }
    .directory-title { font-size: clamp(1.65rem, 4vw, 2.3rem); letter-spacing: -.04em; }
    .store-search { width: min(100%, 380px); }
    .city { margin-top: 1px; }
    .store-mark { width: 46px; height: 46px; display: grid; place-items: center; border-radius: 14px; background: #ffeaca; color: #774408; font-weight: 850; }
    .store-mark[data-accent="1"] { background: #dceafe; color: #224b8d; }
    .store-mark[data-accent="2"] { background: #d9f1e9; color: #1a6051; }
    article button { justify-self: start; }
    @media (max-width: 650px) {
      .hero-layout { grid-template-columns: 1fr; position: relative; }
      .hero-layout > div:first-child { z-index: 1; }
      .emblem { width: 170px; position: absolute; right: -80px; top: 35px; opacity: .24; pointer-events: none; }
    }
  `
})
export class Directory {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('storeSearch');
  readonly stores = signal<Store[] | null>(null);
  readonly error = signal('');
  readonly search = signal('');
  readonly filteredStores = computed(() => {
    const query = fold(this.search());
    return (this.stores() ?? []).filter((store) => fold(store.name).includes(query) || fold(store.city).includes(query));
  });
  readonly hasSavedCode = savedStoreCode;

  constructor() { void this.load(); }

  async load() {
    this.error.set('');
    try { this.stores.set(await this.api.request<Store[]>('GET', '/stores')); }
    catch (error) { this.error.set(errorText(error)); }
  }

  clearSearch() {
    this.search.set('');
    this.searchInput()?.nativeElement.focus();
  }

  open(store: Store) {
    if (savedStoreCode(store.id)) {
      void this.router.navigate(['/tienda', store.id]);
      return;
    }
    this.dialog.open<AccessDialog, Store, StandingsView>(AccessDialog, { data: store, width: '440px' }).afterClosed()
      .subscribe((view) => {
        if (view) void this.router.navigate(['/tienda', store.id], { info: view });
      });
  }
}
