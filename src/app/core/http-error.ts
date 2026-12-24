import { HttpErrorResponse } from '@angular/common/http';

export function errorText(error: unknown): string {
  return error instanceof HttpErrorResponse && typeof error.error?.error === 'string'
    ? error.error.error : 'No se pudo completar la solicitud. Inténtalo de nuevo.';
}
