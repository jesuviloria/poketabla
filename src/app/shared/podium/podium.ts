import { Component, input, output } from '@angular/core';
import { Player } from '../../core/models';

@Component({
  selector: 'pt-podium',
  template: `
    <section class="podium" aria-labelledby="podium-title">
      <h2 id="podium-title"><i class="pi pi-trophy" aria-hidden="true"></i> {{ title() }}</h2>
      <ol class="podium-places">
        @for (player of players(); track player) {
          <li class="podium-place" [attr.data-place]="player.position">
            <span class="rank">{{ player.position }}</span>
            <span class="medal">{{ medals[player.position - 1] }}</span>
            <button type="button" class="player-profile-link" aria-haspopup="dialog" (click)="playerSelected.emit(player)">{{ player.name }}</button>
            <span class="podium-points">{{ player.points }} pts</span>
          </li>
        }
      </ol>
    </section>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .podium { border: 1px solid var(--line); border-radius: 16px; padding: clamp(12px, 3vw, 24px); background: var(--subtle-surface); }
    .podium h2 { text-align: center; margin-bottom: 16px; }
    .podium h2 i { color: var(--gold-ink); }
    .podium-places { padding: 0; margin: 0; list-style: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: clamp(5px, 2vw, 16px); }
    [data-place="1"] { --metal-ink: #694800; --metal-base: #ffdf7b; --metal-bg: #fff3ca; }
    [data-place="2"] { --metal-ink: #34465f; --metal-base: #dce5f3; --metal-bg: #edf2fa; }
    [data-place="3"] { --metal-ink: #732f14; --metal-base: #f2bb9b; --metal-bg: #fae7db; }
    .podium-place { grid-row: 1; display: grid; justify-items: center; gap: 4px; align-content: start; text-align: center;
      padding: clamp(7px, 2vw, 16px); min-width: 0; border-radius: 13px 13px 5px 5px; background: var(--metal-bg); color: var(--metal-ink); }
    .podium-place[data-place="1"] { grid-column: 2; border-bottom: 36px solid var(--metal-base); }
    .podium-place[data-place="2"] { grid-column: 1; margin-top: 13px; border-bottom: 23px solid var(--metal-base); }
    .podium-place[data-place="3"] { grid-column: 3; margin-top: 23px; border-bottom: 13px solid var(--metal-base); }
    .player-profile-link { font-size: clamp(.78rem, 2.3vw, 1.05rem); }
    .rank { width: 32px; height: 32px; border-radius: 50%; display: inline-grid; place-items: center;
      font-weight: 800; font-size: .8rem; background: var(--metal-base); color: var(--metal-ink); }
    .medal { font-weight: 800; font-size: .75rem; }
    .podium-points { font-size: .78rem; }
  `
})
export class Podium {
  readonly players = input.required<readonly Player[]>();
  readonly title = input('Podio del torneo');
  readonly playerSelected = output<Player>();
  readonly medals = ['Oro', 'Plata', 'Bronce'];
}
