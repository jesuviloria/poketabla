import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { ScoringConfig, StandingsView } from './models';
import { clearStoreCode, savedStoreCode } from './store-code';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  async storeStandings(id: string, code: string) {
    try { return await this.request<StandingsView>('POST', '/stores/' + encodeURIComponent(id) + '/standings', { code }); }
    catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 403 && savedStoreCode(id) === code) {
        clearStoreCode(id);
      }
      throw error;
    }
  }

  async request<T>(method: string, url: string, body?: unknown): Promise<T> {
    const user = this.auth.currentUser();
    try { return await firstValueFrom(this.http.request<T>(method, '/api' + url, { body, withCredentials: true })); }
    catch (error) {
      this.auth.recoverSession(error, user);
      throw error;
    }
  }

  updateStoreScoring(config: ScoringConfig) {
    return this.request<ScoringConfig>('PUT', '/store/scoring', config);
  }

  async downloadExcelTemplate() {
    const user = this.auth.currentUser();
    let blob: Blob;
    try {
      blob = await firstValueFrom(this.http.get('/api/store/template', {
        withCredentials: true, responseType: 'blob'
      }));
    } catch (error) {
      this.auth.recoverSession(error, user);
      throw error;
    }
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = 'plantilla-poketabla.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
}
