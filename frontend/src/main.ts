import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';
import { provideHttpClient } from '@angular/common/http';
import { inject, LOCALE_ID, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { definePreset } from '@primeng/themes';
import Aura from '@primeng/themes/aura';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { App } from './app/app';
import { routes } from './app/app.routes';
import { AuthService } from './app/core/auth.service';

const pokeTablaTheme = definePreset(Aura, {
  semantic: {
    primary: {
      50: '{blue.50}', 100: '{blue.100}', 200: '{blue.200}', 300: '{blue.300}',
      400: '{blue.400}', 500: '#1e3a8a', 600: '#192e69', 700: '#0f1e3a',
      800: '#0c182e', 900: '#091223', 950: '#060d1a'
    },
    focusRing: { width: '2px' },
    formField: {
      borderRadius: '12px',
      focusRing: { width: '{focus.ring.width}', style: '{focus.ring.style}', color: '{primary.color}', offset: '2px' }
    },
    overlay: { modal: { borderRadius: '16px' }, select: { borderRadius: '{form.field.border.radius}' } }
  },
  components: {
    button: { root: { borderRadius: '999px', label: { fontWeight: '600' } } },
    card: { root: { borderRadius: '16px', shadow: '0 6px 24px #0f1e3a0d' } },
    tag: {
      root: { borderRadius: '12px' },
      colorScheme: { light: { info: { background: '{primary.100}', color: '{primary.500}' } } }
    }
  }
});

registerLocaleData(localeEs);
bootstrapApplication(App, {
  providers: [
    provideRouter(routes), provideHttpClient(), { provide: LOCALE_ID, useValue: 'es' },
    provideAppInitializer(() => inject(AuthService).restoreSession()),
    providePrimeNG({ theme: { preset: pokeTablaTheme, options: { darkModeSelector: false } } }),
    MessageService, ConfirmationService
  ]
}).catch((error: unknown) => console.error(error));
