import { StoreLocation } from '../core/models';

export function locationLabel({ city, state, country }: StoreLocation) {
  return [...new Set([city, state, country].filter(Boolean))].join(', ');
}

export function withCityOption(options: { name: string }[], city: string) {
  return city.trim() && !options.some(({ name }) => name === city) ? [...options, { name: city }] : options;
}
