import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';
import { Api, errorText, StandingsView, Store, storeCode } from './api';

@Component({
  imports: [FormsModule, ButtonModule, CardModule, DialogModule, InputTextModule, TagModule],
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
        <div class="grid">
          @for (store of entries; track store.id; let i = $index) {
            <p-card><article class="stack">
              <div class="row between">
                <span class="store-mark" [attr.data-accent]="i % 3" aria-hidden="true">{{ store.name.slice(0, 2).toUpperCase() }}</span>
                <p-tag severity="secondary" [value]="store.tournamentCount + (store.tournamentCount === 1 ? ' torneo' : ' torneos')" />
              </div>
              <div><h2>{{ store.name }}</h2><p class="subtitle city">{{ store.city }}</p></div>
              <p-button label="Ingresar código" icon="pi pi-arrow-right" iconPos="right" [outlined]="true" (onClick)="open(store)" />
            </article></p-card>
          } @empty { <p class="empty">Todavía no hay tiendas activas.</p> }
        </div>
      } @else { <p role="status">Cargando tiendas…</p> }
    </section>
    <p-dialog header="Ingresa el código" [modal]="true" [style]="{ width: 'min(92vw, 480px)' }"
      [visible]="!!dialogStore()" (visibleChange)="!$event && close()" [closable]="!busy()" [closeOnEscape]="!busy()"
      [draggable]="false" [resizable]="false" closeAriaLabel="Cerrar">
      @if (dialogStore(); as store) {
        <form class="stack" (ngSubmit)="unlock()">
          <p>Solicita a <strong>{{ store.name }}</strong> el código para consultar sus clasificaciones.</p>
          <div class="field">
            <label for="store-code">Código de acceso</label>
            <input pInputText id="store-code" [(ngModel)]="code" name="code" required maxlength="32"
              autocomplete="off" autocapitalize="characters" />
          </div>
          @if (dialogError()) { <p class="error" role="alert">{{ dialogError() }}</p> }
          <div class="row actions">
            <p-button label="Cancelar" variant="text" [disabled]="busy()" (onClick)="close()" />
            <p-button label="Ver tablas" type="submit" [loading]="busy()" [disabled]="!code.trim()" />
          </div>
        </form>
      }
    </p-dialog>
  `,
  styles: `
    .hero { color: white; background: radial-gradient(ellipse at 85% 35%, #234e9a 0, transparent 54%), #13243f; overflow: hidden; }
    .hero-layout { min-height: 360px; padding-block: 54px; display: grid; grid-template-columns: 1.3fr 1fr; align-items: center; gap: 18px; }
    .hero .eyebrow { color: #a9c8ff; }
    h1 { margin-block: 12px; font-size: clamp(2.7rem, 6vw, 5rem); line-height: .98; letter-spacing: -.065em; }
    h1 em { color: var(--gold); font-style: normal; }
    .hero-copy { color: #d4dff0; max-width: 47ch; margin-bottom: 22px; }
    .hero a { background: var(--gold); border-color: var(--gold); color: #17213a; }
    .hero a:hover { background: #ffe695; border-color: #ffe695; }
    .emblem { width: min(100%, 290px); aspect-ratio: 1; justify-self: center; border-radius: 50%; display: grid; place-items: center; border: 1px solid #ffffff33; box-shadow: 0 0 0 24px #ffffff09, 0 0 0 55px #ffffff09; }
    .ball { width: 75%; aspect-ratio: 1; border: 9px solid #101b2c; border-radius: 50%; background: linear-gradient(#ff706d 47%, #101b2c 47% 53%, #dceafb 53%); display: grid; place-items: center; transform: rotate(-18deg); box-shadow: 0 16px 25px #08142777; }
    .ball span { width: 28%; aspect-ratio: 1; border: 8px solid #101b2c; border-radius: 50%; background: white; box-shadow: inset 0 0 0 5px #dceafb; }
    .directory-title { font-size: clamp(1.65rem, 4vw, 2.3rem); letter-spacing: -.04em; }
    .city { margin-top: 1px; }
    .store-mark { width: 46px; height: 46px; display: grid; place-items: center; border-radius: 14px; background: #ffeaca; color: #774408; font-weight: 850; }
    .store-mark[data-accent="1"] { background: #dceafe; color: #224b8d; }
    .store-mark[data-accent="2"] { background: #d9f1e9; color: #1a6051; }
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
  readonly stores = signal<Store[] | null>(null);
  readonly error = signal('');
  readonly dialogStore = signal<Store | null>(null);
  readonly dialogError = signal('');
  readonly busy = signal(false);
  code = '';

  constructor() { void this.load(); }

  async load() {
    this.error.set('');
    try { this.stores.set(await this.api.request<Store[]>('GET', '/stores')); }
    catch (error) { this.error.set(errorText(error)); }
  }

  open(store: Store) {
    this.code = sessionStorage.getItem(storeCode(store.id)) ?? '';
    this.dialogError.set('');
    this.dialogStore.set(store);
  }

  close() { this.dialogStore.set(null); }

  async unlock() {
    const store = this.dialogStore();
    const code = this.code.trim();
    if (!store || !code || this.busy()) return;
    this.dialogError.set('');
    this.busy.set(true);
    try {
      await this.api.request<StandingsView>('POST', '/stores/' + store.id + '/standings', { code });
      sessionStorage.setItem(storeCode(store.id), code);
      this.close();
      await this.router.navigate(['/tienda', store.id]);
    } catch (error) { this.dialogError.set(errorText(error)); }
    finally { this.busy.set(false); }
  }
}
