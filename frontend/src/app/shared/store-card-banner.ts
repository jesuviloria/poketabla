import { Component, input, linkedSignal } from '@angular/core';

@Component({
  selector: 'pt-store-card-banner',
  template: `
    @if (image()) {
      <img #art class="art" [class.contain]="containImage()" [style.background-color]="backdrop()" [src]="image()"
        alt="" loading="lazy" decoding="async" (load)="updateImage(art)" />
    } @else {
      <svg class="watermark" viewBox="0 0 112 112" fill="none" aria-hidden="true">
        <circle cx="56" cy="56" r="51" />
        <path d="M5 56h33m36 0h33" />
        <circle cx="56" cy="56" r="18" />
        <circle cx="56" cy="56" r="9" />
      </svg>
      <div class="shade" aria-hidden="true"></div>
    }
    <div class="heading" [class.custom]="image()">
      @if (!image()) { <span class="brand"><span aria-hidden="true"></span> PokeTabla</span> }
      <ng-content />
    </div>
  `,
  styles: `
    :host {
      position: relative; isolation: isolate; display: grid; align-items: end; min-width: 0;
      min-height: var(--store-banner-height, 10.75rem); overflow: hidden; color: #fff;
      background: radial-gradient(ellipse at 90% 0%, #176e95, transparent 66%),
        linear-gradient(135deg, #1e3a8a, #101e35 82%);
    }
    .art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; background: #0b1220; }
    .art.contain { object-fit: contain; padding: 8px 12px 42px; }
    .watermark {
      position: absolute; inset: -25% -5% auto auto; width: clamp(175px, 65%, 335px); aspect-ratio: 1;
      color: #d8ecff; opacity: .22; stroke: currentColor; stroke-width: 4; transform: rotate(-22deg);
    }
    .shade { position: absolute; inset: 0; background: linear-gradient(0deg, #071226ed, #07122674 65%, #07122620); }
    .heading { position: relative; display: grid; justify-items: start; gap: 7px; padding: 18px; min-width: 0; }
    .heading.custom {
      padding-top: 26px;
      background: linear-gradient(to bottom, transparent, #071226bf 26px, #071226e6);
      text-shadow: 0 1px 3px #071226b3;
    }
    .brand {
      display: flex; align-items: center; gap: 6px; padding: 4px 9px; border-radius: 999px;
      background: #0b1834; color: #fff; font-size: .72rem; font-weight: 800; letter-spacing: .05em;
    }
    .brand span { width: 6px; aspect-ratio: 1; border-radius: 50%; background: var(--gold); }
  `
})
export class StoreCardBanner {
  readonly image = input('');
  readonly containImage = linkedSignal({ source: this.image, computation: (): boolean => false });
  readonly backdrop = linkedSignal({ source: this.image, computation: (): string | null => null });

  updateImage(image: HTMLImageElement) {
    if (image.currentSrc !== image.src) return;
    this.containImage.set(image.naturalWidth / image.naturalHeight < 1.35);
    this.backdrop.set(sampleBackdrop(image));
  }
}

function sampleBackdrop(image: HTMLImageElement) {
  const size = 48;
  const canvas = image.ownerDocument.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return null;

  let pixels: Uint8ClampedArray;
  try {
    context.drawImage(image, 0, 0, size, size);
    pixels = context.getImageData(0, 0, size, size).data;
  } catch {
    return null;
  }

  let borderAlpha = 0, borderRed = 0, borderGreen = 0, borderBlue = 0;
  let luminance = 0, chroma = 0, visible = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = 4 * (y * size + x);
      const r = pixels[index], g = pixels[index + 1], b = pixels[index + 2], a = pixels[index + 3];
      if (x === 0 || x === size - 1 || y === 0 || y === size - 1) {
        borderAlpha += a;
        borderRed += r * a;
        borderGreen += g * a;
        borderBlue += b * a;
      }
      if (a >= 64) {
        luminance += .2126 * linearChannel(r) + .7152 * linearChannel(g) + .0722 * linearChannel(b);
        chroma += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
        visible++;
      }
    }
  }

  if (borderAlpha >= 200 * (4 * size - 4)) {
    return 'rgb(' + [borderRed, borderGreen, borderBlue].map((sum) => Math.round(sum / borderAlpha)).join(', ') + ')';
  }
  if (!visible) return null;
  return luminance / visible < .45 && chroma / visible < .25 ? '#f8fafc' : '#0b1220';
}

function linearChannel(channel: number) {
  const value = channel / 255;
  return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
}
