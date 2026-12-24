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
import { ThemeService } from './app/core/theme.service';

const pokeTablaTheme = definePreset(Aura, {
  semantic: {
    primary: {
      50: '{blue.50}', 100: '{blue.100}', 200: '{blue.200}', 300: '{blue.300}',
      400: '{blue.400}', 500: '#1e3a8a', 600: '#192e69', 700: '#0f1e3a',
      800: '#0c182e', 900: '#091223', 950: '#060d1a'
    },
    colorScheme: {
      dark: {
        surface: {
          0: '#ffffff', 50: '#f1f5f9', 100: '#e2e8f0', 200: '#cbd5e1', 300: '#a8b8d0',
          400: '#8295b2', 500: '#607694', 600: '#465d7f', 700: '#364969', 800: '#22314c',
          900: '#151f34', 950: '#0c1425'
        }
      }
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
    provideAppInitializer(() => { inject(ThemeService); }),
    providePrimeNG({ theme: { preset: pokeTablaTheme, options: { darkModeSelector: '.dark-theme' } } }),
    MessageService, ConfirmationService
  ]
}).catch((error: unknown) => console.error(error));
