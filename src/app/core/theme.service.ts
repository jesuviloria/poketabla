import { DOCUMENT, inject, Injectable, signal } from '@angular/core';

const preferenceKey = 'poketabla-theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;
  readonly dark = signal(false);

  constructor() {
    const preference = this.readPreference();
    this.apply(preference === 'dark' ||
      (preference !== 'light' && (this.window?.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false)));
  }

  toggle() {
    const dark = !this.dark();
    this.apply(dark);
    try { this.window?.localStorage.setItem(preferenceKey, dark ? 'dark' : 'light'); } catch { /* Storage may be blocked. */ }
  }

  private readPreference() {
    try { return this.window?.localStorage.getItem(preferenceKey); } catch { return null; }
  }

  private apply(dark: boolean) {
    this.dark.set(dark);
    this.document.documentElement.classList.toggle('dark-theme', dark);
  }
}
