import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ApiService } from '../../core/api.service';
import { errorText } from '../../core/http-error';
import { StandingsView } from '../../core/models';
import { saveStoreCode } from '../../core/store-code';

@Component({
  selector: 'pt-store-access-form',
  imports: [FormsModule, ButtonModule, InputTextModule],
  template: `
    <form class="stack" (ngSubmit)="unlock()" [attr.aria-busy]="busy()">
      <div class="field">
        <label for="store-code">Código de acceso</label>
        <input pInputText id="store-code" [ngModel]="code()" (ngModelChange)="edit($event)" name="code" required maxlength="32"
          autocomplete="off" autocapitalize="characters" spellcheck="false" [readonly]="busy()"
          [attr.aria-describedby]="ariaDescribedBy()" />
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="row actions">
        <ng-content />
        <p-button type="submit" [loading]="busy()" [disabled]="!code().trim()"
          [label]="busy() ? 'Consultando…' : 'Ver tablas'" />
      </div>
    </form>
  `,
  styles: `.field { width: min(100%, 380px); } .actions { justify-content: flex-end; }`
})
export class StoreAccessForm {
  private readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);
  private revision = 0;
  readonly storeId = input.required<string>();
  readonly ariaDescribedBy = input<string | null>(null);
  readonly unlocked = output<StandingsView>();
  readonly storeUnavailable = output<string>();
  readonly error = signal('');
  readonly busy = signal(false);
  readonly code = signal('');

  ngOnChanges() {
    this.revision++;
    this.code.set('');
    this.error.set('');
    this.busy.set(false);
  }

  edit(value: string) {
    this.code.set(value);
    this.error.set('');
  }

  async unlock() {
    const code = this.code().trim();
    if (this.busy() || !code) return;
    const revision = this.revision;
    const isCurrent = () => !this.destroyRef.destroyed && revision === this.revision;
    this.error.set('');
    this.busy.set(true);
    try {
      const id = this.storeId();
      const view = await this.api.storeStandings(id, code);
      if (!isCurrent()) return;
      saveStoreCode(id, code);
      this.unlocked.emit(view);
    } catch (error) {
      if (!isCurrent()) return;
      const message = errorText(error);
      this.error.set(message);
      if (error instanceof HttpErrorResponse && error.status === 404) this.storeUnavailable.emit(message);
    } finally {
      if (isCurrent()) this.busy.set(false);
    }
  }
}
