import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';
import { provideHttpClient } from '@angular/common/http';
import { LOCALE_ID } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import Aura from '@primeng/themes/aura';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { App, routes } from './app/app';

registerLocaleData(localeEs);
bootstrapApplication(App, {
  providers: [
    provideRouter(routes), provideHttpClient(), { provide: LOCALE_ID, useValue: 'es' },
    providePrimeNG({ theme: { preset: Aura, options: { darkModeSelector: false } } }),
    MessageService, ConfirmationService
  ]
}).catch((error: unknown) => console.error(error));
