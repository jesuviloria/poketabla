import type { Store } from '../core/models';
import { fold } from './normalize-text';
import { locationLabel } from './store-location';

export interface StoreFilters { country: string; city: string; search: string; }

type FilterableStore = Pick<Store, 'name' | 'country' | 'state' | 'city' | 'place'>;
const key = (value?: string) => fold(value ?? '');
const matches = (value: string | undefined, selection: string) => !selection || key(value) === selection;

function options(values: readonly (string | undefined)[]) {
  const names = new Map<string, string>();
  for (const value of values) {
    const name = value?.trim();
    if (name && !names.has(key(name))) names.set(key(name), name);
  }
  return [...names].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'es'));
}

export function storeCountries(stores: readonly FilterableStore[]) {
  return options(stores.map(({ country }) => country));
}

export function storeCities(stores: readonly FilterableStore[], country: string) {
  return options(stores.filter((store) => matches(store.country, key(country))).map(({ city }) => city));
}

export function filterStores<T extends FilterableStore>(stores: readonly T[], filters: StoreFilters): T[] {
  const country = key(filters.country);
  const city = key(filters.city);
  const search = key(filters.search);
  return stores.filter((store) => matches(store.country, country) && matches(store.city, city) && (!search ||
    [store.name, store.city, store.country, store.state, store.place, locationLabel(store)].some((value) => key(value).includes(search))));
}
