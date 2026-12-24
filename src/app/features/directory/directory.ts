import { DOCUMENT } from '@angular/common';
import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { ApiService } from '../../core/api.service';
import { errorText } from '../../core/http-error';
import { StandingsView, Store } from '../../core/models';
import { savedStoreCode } from '../../core/store-code';
import { locationLabel } from '../../shared/store-location';
import { StoreAccessForm } from '../../shared/store-access/store-access-form';
import { StoreCardBanner } from '../../shared/store-card-banner';
import { filterStores, storeCities, storeCountries } from '../../shared/store-filters';

@Component({
  imports: [FormsModule, ButtonModule, CardModule, DialogModule, InputTextModule, SelectModule, TagModule, StoreAccessForm, StoreCardBanner],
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
          <div class="panel filter-bar" role="group" aria-label="Filtros de tiendas">
            <div class="form-grid">
              <div class="field">
                <label id="directory-country-label" for="directory-country">País</label>
                <p-select inputId="directory-country" ariaLabelledBy="directory-country-label" [options]="countries()"
                  optionLabel="label" optionValue="value" [ngModel]="country()" (ngModelChange)="selectCountry($event)" appendTo="body" />
              </div>
              <div class="field">
                <label id="directory-city-label" for="directory-city">Ciudad</label>
                <p-select inputId="directory-city" ariaLabelledBy="directory-city-label" [options]="cities()"
                  optionLabel="label" optionValue="value" [ngModel]="city()" (ngModelChange)="city.set($event)" appendTo="body" />
              </div>
              <div class="field">
                <label for="store-search">Buscar tienda</label>
                <input pInputText #storeSearch id="store-search" type="search" [value]="search()" (input)="search.set(storeSearch.value)"
                  placeholder="Nombre o ubicación" />
              </div>
            </div>
            @if (filtersActive()) {
              <p-button type="button" label="Limpiar filtros" icon="pi pi-filter-slash" variant="text" (onClick)="clearFilters()" />
            }
          </div>
        }
        <div class="grid store-grid">
          @for (store of filteredStores(); track store.id) {
            <p-card class="store-card"><article>
              <pt-store-card-banner [image]="store.cardImage"><h2>{{ store.name }}</h2></pt-store-card-banner>
              <div class="stack store-details">
                <div class="row between">
                  <p class="city break-word"><i class="pi pi-map-marker" aria-hidden="true"></i> {{ locationLabel(store) }}</p>
                  <p-tag severity="secondary" [value]="store.tournamentCount + (store.tournamentCount === 1 ? ' torneo' : ' torneos')" />
                </div>
                @if (store.place) { <p class="address break-word">{{ store.place }}</p> }
                <p-button [label]="hasSavedCode(store.id) ? 'Ver clasificación' : 'Ingresar código'" icon="pi pi-arrow-right" iconPos="right"
                  [outlined]="true" (onClick)="open(store, $event)" />
              </div>
            </article></p-card>
          } @empty { <p class="empty" role="status">{{ entries.length
              ? 'No se encontraron tiendas con esos filtros'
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
    .hero { color: white; background: radial-gradient(ellipse at 85% 35%, var(--brand-blue) 0, transparent 65%), var(--brand-navy); overflow: hidden; }
    .hero-layout { min-height: 360px; padding-block: 54px; display: grid; grid-template-columns: 1.3fr 1fr; align-items: center; gap: 18px; }
    .hero .eyebrow { color: #a9c8ff; }
    h1 { margin-block: 12px; font-size: clamp(2.7rem, 6vw, 5rem); line-height: .98; letter-spacing: -.065em; }
    h1 em { color: var(--gold); font-style: normal; }
    .hero-copy { color: #d4dff0; max-width: 47ch; margin-bottom: 22px; }
    .hero a { background: var(--gold); border-color: var(--gold); color: var(--brand-navy); }
    .hero a:hover { background: var(--gold-soft); border-color: var(--gold-soft); }
    .hero a:focus-visible { outline-color: var(--gold); }
    .emblem { width: min(100%, 290px); aspect-ratio: 1; justify-self: center; border-radius: 50%; display: grid; place-items: center; border: 1px solid #ffffff33; box-shadow: 0 0 0 24px #ffffff09, 0 0 0 55px #ffffff09; }
    .ball { width: 75%; aspect-ratio: 1; border: 9px solid #101b2c; border-radius: 50%; background: linear-gradient(#ff706d 47%, #101b2c 47% 53%, #dceafb 53%); display: grid; place-items: center; transform: rotate(-18deg); box-shadow: 0 16px 25px #08142777; }
    .ball span { width: 28%; aspect-ratio: 1; border: 8px solid #101b2c; border-radius: 50%; background: white; box-shadow: inset 0 0 0 5px #dceafb; }
    .directory-title { font-size: clamp(1.65rem, 4vw, 2.3rem); letter-spacing: -.04em; }
    .filter-bar > p-button { display: inline-block; margin-top: 8px; }
    .store-grid { grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr)); }
    .store-card { display: block; min-width: 0; --p-card-body-padding: 0; }
    .store-card article { border-radius: calc(var(--panel-radius) - 1px); overflow: hidden; }
    .store-details { padding: 16px 18px 18px; gap: 12px; }
    .city { font-size: .9rem; font-weight: 700; min-width: 0; }
    .city i { color: var(--blue); margin-right: 2px; }
    .address { font-size: .85rem; color: var(--muted); }
    article h2 { overflow-wrap: anywhere; font-size: clamp(1.25rem, 3vw, 1.65rem); line-height: 1.14; letter-spacing: -.035em; }
    article p-button { justify-self: start; }
    @media (max-width: 650px) {
      .hero-layout { grid-template-columns: minmax(0, 1fr); position: relative; min-height: 320px; padding-block: 40px; }
      .hero-layout > div:first-child { z-index: 1; }
      .emblem { width: 170px; position: absolute; right: -80px; top: 35px; opacity: .24; pointer-events: none; }
    }
  `
})
export class Directory {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('storeSearch');
  private dialogTrigger: HTMLElement | null = null;
  readonly stores = signal<Store[] | null>(null);
  readonly error = signal('');
  readonly search = signal('');
  readonly country = signal('');
  readonly city = signal('');
  readonly locationLabel = locationLabel;
  readonly countries = computed(() => [{ label: 'Todos los países', value: '' }, ...storeCountries(this.stores() ?? [])]);
  readonly cities = computed(() => [{ label: 'Todas las ciudades', value: '' }, ...storeCities(this.stores() ?? [], this.country())]);
  readonly filtersActive = computed(() => Boolean(this.country() || this.city() || this.search().trim()));
  readonly filteredStores = computed(() =>
    filterStores(this.stores() ?? [], { country: this.country(), city: this.city(), search: this.search() }));
  readonly dialogStore = signal<Store | null>(null);
  readonly hasSavedCode = savedStoreCode;

  constructor() { void this.load(); }

  async load() {
    this.error.set('');
    try { this.stores.set(await this.api.request<Store[]>('GET', '/stores')); }
    catch (error) { this.error.set(errorText(error)); }
  }

  selectCountry(country: string) {
    if (country === this.country()) return;
    this.country.set(country);
    this.city.set('');
  }

  clearFilters() {
    this.country.set('');
    this.city.set('');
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
