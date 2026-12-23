import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';
import { Api, errorText, fold, savedStoreCode, saveStoreCode, StandingsView, Store } from './api';

@Component({
  selector: 'pt-store-access-form',
  imports: [FormsModule, ButtonModule, InputTextModule],
  template: `
    <form class="stack" (ngSubmit)="unlock()" [attr.aria-busy]="busy()">
      <div class="field">
        <label for="store-code">Código de acceso</label>
        <input pInputText id="store-code" [ngModel]="code()" (ngModelChange)="edit($event)" name="code" required maxlength="32"
          autocomplete="off" autocapitalize="characters" spellcheck="false" [readonly]="busy()"
          [attr.aria-describedby]="ariaDescribedBy()" />
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="row actions">
        <ng-content />
        <p-button type="submit" [loading]="busy()" [disabled]="!code().trim()"
          [label]="busy() ? 'Consultando…' : 'Ver tablas'" />
      </div>
    </form>
  `,
  styles: `.field { width: min(100%, 380px); } .actions { justify-content: flex-end; }`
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
  imports: [ButtonModule, CardModule, DialogModule, InputTextModule, TagModule, StoreAccessForm],
  template: `
    <section class="hero">
      <div class="wrap hero-layout">
        <div>
          <p class="eyebrow">Pokémon TCG · Clasificaciones de torneos</p>
          <h1>Tu próxima partida<br>empieza <em>aquí.</em></h1>
          <p class="hero-copy">Encuentra tu tienda y consulta las posiciones, los resultados y los puntos de tus torneos con el código que te comparta.</p>
          <a pButton href="#tiendas">Explorar tiendas <i class="pi pi-arrow-down" aria-hidden="true"></i></a>
        </div>
        <div class="emblem" aria-hidden="true"><div class="ball"><span></span></div></div>
      </div>
    </section>
    <section id="tiendas" class="wrap page">
      <div class="row between">
        <div><p class="eyebrow">Comunidad de juego</p><h2 class="directory-title">Tiendas participantes</h2></div>
        @if (stores(); as entries) { <p-tag severity="info" [value]="entries.length + (entries.length === 1 ? ' tienda activa' : ' tiendas activas')" /> }
      </div>
      @if (error()) {
        <div class="error row between" role="alert">{{ error() }} <p-button label="Reintentar" variant="text" (onClick)="load()" /></div>
      } @else if (stores(); as entries) {
        @if (entries.length) {
          <div class="field store-search">
            <label for="store-search">Buscar tienda</label>
            <div class="row">
              <input pInputText #storeSearch id="store-search" type="search" [value]="search()" (input)="search.set(storeSearch.value)"
                placeholder="Nombre o ciudad" />
              @if (search()) { <p-button type="button" label="Limpiar" variant="text" ariaLabel="Limpiar búsqueda" (onClick)="clearSearch()" /> }
            </div>
          </div>
        }
        <div class="grid">
          @for (store of filteredStores(); track store.id; let i = $index) {
            <p-card><article class="stack">
              <div class="row between">
                <span class="store-mark" [attr.data-accent]="i % 3" aria-hidden="true">{{ store.name.slice(0, 2).toUpperCase() }}</span>
                <p-tag severity="secondary" [value]="store.tournamentCount + (store.tournamentCount === 1 ? ' torneo' : ' torneos')" />
              </div>
              <div><h2>{{ store.name }}</h2><p class="subtitle city">{{ store.city }}</p></div>
              <p-button [label]="hasSavedCode(store.id) ? 'Ver clasificación' : 'Ingresar código'" icon="pi pi-arrow-right" iconPos="right" [outlined]="true" (onClick)="open(store, $event)" />
            </article></p-card>
          } @empty { <p class="empty" role="status">{{ entries.length
              ? 'No encontramos tiendas. Prueba con otro nombre o ciudad.'
              : 'Todavía no hay tiendas activas.' }}</p> }
        </div>
      } @else { <p role="status">Cargando tiendas…</p> }
    </section>
    <p-dialog header="Ingresa el código" [modal]="true" [style]="{ width: 'min(92vw, 480px)' }"
      [visible]="!!dialogStore()" (visibleChange)="!$event && dialogStore.set(null)" (onHide)="restoreDialogFocus()"
      [draggable]="false" [resizable]="false" closeAriaLabel="Cerrar">
      @if (dialogStore(); as store) {
        <div class="stack">
          <p>Solicita a <strong>{{ store.name }}</strong> el código para consultar sus clasificaciones.</p>
          <pt-store-access-form [storeId]="store.id" (unlocked)="openStandings($event)">
            <p-button label="Cancelar" variant="text" (onClick)="dialogStore.set(null)" />
          </pt-store-access-form>
        </div>
      }
    </p-dialog>
  `,
  styles: `
    .hero { color: white; background: radial-gradient(ellipse at 85% 35%, var(--blue) 0, transparent 65%), var(--ink); overflow: hidden; }
    .hero-layout { min-height: 360px; padding-block: 54px; display: grid; grid-template-columns: 1.3fr 1fr; align-items: center; gap: 18px; }
    .hero .eyebrow { color: #a9c8ff; }
    h1 { margin-block: 12px; font-size: clamp(2.7rem, 6vw, 5rem); line-height: .98; letter-spacing: -.065em; }
    h1 em { color: var(--gold); font-style: normal; }
    .hero-copy { color: #d4dff0; max-width: 47ch; margin-bottom: 22px; }
    .hero a { background: var(--gold); border-color: var(--gold); color: var(--ink); }
    .hero a:hover { background: var(--gold-soft); border-color: var(--gold-soft); }
    .hero a:focus-visible { outline-color: var(--gold); }
    .emblem { width: min(100%, 290px); aspect-ratio: 1; justify-self: center; border-radius: 50%; display: grid; place-items: center; border: 1px solid #ffffff33; box-shadow: 0 0 0 24px #ffffff09, 0 0 0 55px #ffffff09; }
    .ball { width: 75%; aspect-ratio: 1; border: 9px solid #101b2c; border-radius: 50%; background: linear-gradient(#ff706d 47%, #101b2c 47% 53%, #dceafb 53%); display: grid; place-items: center; transform: rotate(-18deg); box-shadow: 0 16px 25px #08142777; }
    .ball span { width: 28%; aspect-ratio: 1; border: 8px solid #101b2c; border-radius: 50%; background: white; box-shadow: inset 0 0 0 5px #dceafb; }
    .directory-title { font-size: clamp(1.65rem, 4vw, 2.3rem); letter-spacing: -.04em; }
    .store-search { width: min(100%, 450px); }
    .store-search input { width: auto; flex: 1 1 180px; }
    .city { margin-top: 1px; }
    .store-mark { width: 46px; height: 46px; display: grid; place-items: center; border-radius: 14px; background: var(--gold-soft); color: var(--ink); font-weight: 850; }
    .store-mark[data-accent="1"] { background: var(--p-primary-100); color: var(--blue); }
    .store-mark[data-accent="2"] { background: #e2e8f0; color: var(--muted); }
    article h2 { overflow-wrap: anywhere; font-size: 1.2rem; }
    article p-button { justify-self: start; }
    @media (max-width: 650px) {
      .hero-layout { grid-template-columns: minmax(0, 1fr); position: relative; min-height: 320px; padding-block: 40px; }
      .hero-layout > div:first-child { z-index: 1; }
      .emblem { width: 170px; position: absolute; right: -80px; top: 35px; opacity: .24; pointer-events: none; }
    }
  `
})
export class Directory {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('storeSearch');
  private dialogTrigger: HTMLElement | null = null;
  readonly stores = signal<Store[] | null>(null);
  readonly error = signal('');
  readonly search = signal('');
  readonly filteredStores = computed(() => {
    const query = fold(this.search());
    return (this.stores() ?? []).filter((store) => fold(store.name).includes(query) || fold(store.city).includes(query));
  });
  readonly dialogStore = signal<Store | null>(null);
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

  open(store: Store, event: MouseEvent) {
    if (savedStoreCode(store.id)) {
      void this.router.navigate(['/tienda', store.id]);
      return;
    }
    this.dialogTrigger = (event.currentTarget ?? this.document.activeElement) as HTMLElement | null;
    this.dialogStore.set(store);
  }

  restoreDialogFocus() {
    const trigger = this.dialogTrigger;
    this.dialogTrigger = null;
    if (trigger?.isConnected) trigger.focus();
  }

  openStandings(view: StandingsView) {
    this.dialogStore.set(null);
    void this.router.navigate(['/tienda', view.store.id], { info: view });
  }
}
