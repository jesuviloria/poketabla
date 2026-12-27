export interface StoreLocation { city: string; country?: string; countryCode?: string; state?: string; stateCode?: string; place?: string; }
export interface LocationOption { name: string; code: string; }
export interface ScoringTier { from: number; to: number; points: number; }
export interface ScoringConfig { mode: 'standard' | 'placement'; tiers: ScoringTier[]; participationPoints: number; }
export interface Store extends StoreLocation { id: string; name: string; tournamentCount: number; cardImage: string; scoringConfig?: ScoringConfig; }
export interface ManagedStore extends StoreLocation { id: string; name: string; code: string; active: boolean; cardImage?: string; scoringConfig?: ScoringConfig; }
export interface User {
  id: string; name: string; email: string; active: boolean;
  role: 'SUPER_ADMIN' | 'STORE_ADMIN'; storeId?: string;
  mustChangePassword: boolean; passwordResetRequestedAt: string | null;
}
export interface Player {
  position: number; name: string; popId: string; category: string;
  wins: number; ties: number; losses: number; points: number;
}
export interface AuditPlayer extends Player { id: string; decklist: string; }
export interface Tournament { id: string; name: string; active: boolean; playerCount: number; season?: string; archived?: boolean; date?: string; }
export interface StandingsView { store: Store; tournaments: (Tournament & { players: Player[] })[]; }
export interface Upload {
  id: string; tournamentId: string; filename: string; mode: 'replace' | 'accumulate'; rows: number; at: string;
}
export interface StorePanel { store: ManagedStore; tournaments: Tournament[]; uploads: Upload[]; }
export interface Dashboard {
  stores: ManagedStore[]; users: User[];
  stats: { stores: number; tournaments: number; players: number; uploads: number };
}
