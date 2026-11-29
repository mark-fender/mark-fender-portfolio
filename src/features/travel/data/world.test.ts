import { describe, expect, it } from 'vitest';
import { countryNames, type CountryCode } from './countries';
import world from './world.json';

describe('world map', () => {
  // The CMS may mark any code on the map as visited, so every one needs a shape.
  it('has a shape for every place it names', () => {
    for (const code of Object.keys(countryNames) as CountryCode[])
      expect(world.countries[code]?.length, code).toBeGreaterThan(0);
    // Mainland, Madeira and the Azores: a rebuild of the map data must not lose the islands.
    expect(world.countries.PT.length).toBeGreaterThanOrEqual(3);
  });
});
