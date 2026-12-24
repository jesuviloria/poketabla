import { Component, input, signal } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { downloadPng } from './png-download';
import { storeLink } from './store-link';

@Component({
  selector: 'pt-store-qr',
  imports: [ButtonModule, DialogModule],
  template: `
    <p-button label="QR" ariaLabel="Mostrar código QR de la tienda" icon="pi pi-qrcode" [outlined]="true" (onClick)="open()" />
    <p-dialog header="Código QR de la tienda" [modal]="true" [visible]="visible()" (visibleChange)="visible.set($event)"
      [style]="{ width: 'min(92vw, 400px)' }">
      <div class="stack">
        @if (image(); as qr) {
          <img [src]="qr" width="256" height="256" alt="Código QR para abrir la clasificación de la tienda" />
          <p class="subtitle">El enlace no incluye el código de acceso.</p>
          <p-button label="Descargar QR" icon="pi pi-download" (onClick)="download(qr)" />
        } @else if (failed()) {
          <p class="error" role="alert">No se pudo generar el código QR.</p>
        } @else {
          <p role="status">Generando código QR…</p>
        }
      </div>
    </p-dialog>
  `,
  styles: `img { display: block; width: min(100%, 256px); height: auto; margin-inline: auto; }`
})
export class StoreQr {
  readonly storeId = input.required<string>();
  readonly visible = signal(false);
  readonly failed = signal(false);
  private readonly qr = signal<{ storeId: string; data: string } | null>(null);

  image() {
    const qr = this.qr();
    return qr?.storeId === this.storeId() ? qr.data : null;
  }

  async open() {
    const storeId = this.storeId();
    this.visible.set(true);
    this.failed.set(false);
    this.qr.set(null);
    try {
      const { toDataURL } = await import('qrcode');
      const data = await toDataURL(storeLink(storeId), { width: 512, margin: 4 });
      if (this.storeId() === storeId) this.qr.set({ storeId, data });
    } catch {
      if (this.storeId() === storeId) this.failed.set(true);
    }
  }

  download(qr: string) {
    downloadPng(qr, 'qr-' + this.storeId() + '.png');
  }
}
