const { fetchUserData } = require('./index');
const conversionsMapping = require('../../destinations/facebook_conversions/data/FBCUserDataConfig.json');
const pixelMapping = require('../../destinations/facebook_pixel/data/FBPIXELUserDataConfig.json');

// Fixed UTF-8 vectors; do not derive expected hashes with the implementation under test.
const vectors = [
  [' Smith ', '6627835f988e2c5e50533d491163072d3f4f41f5c8b04630150debb3722ca2dd'],
  [' Valéry ', '08e1996b5dd49e62a4b4c010d44e4345592a863bb9f8e3976219bac29417149c'],
  ['정', '8fa8cd9c440be61d0151429310034083132b35975c4bea67fdd74158eb51db14'],
];

[
  ['facebook_conversions', 'Facebook Conversions', conversionsMapping],
  ['fb_pixel', 'Facebook Pixel', pixelMapping],
].forEach(([destinationName, canonicalName, mapping]) => {
  describe(`${destinationName} UTF-8 name hashing`, () => {
    it.each(vectors)('hashes explicit names %s with UTF-8', (name, expected) => {
      const message = {
        userId: 'user-1',
        context: { traits: { firstName: name, lastName: name } },
      };
      const result = fetchUserData(message, {}, mapping, destinationName);
      expect(result.fn).toBe(expected);
      expect(result.ln).toBe(expected);
      // Changing name encoding must not change the external ID.
      expect(result.external_id).toBe(
        'c6c289e49e9c05b2145860387b73bcb18df43fb09a1e4a4a9713c76c88bb541b',
      );
    });

    it('passes pre-hashed names through', () => {
      const hashed = vectors[1][1];
      const message = {
        userId: 'user-1',
        context: { traits: { firstName: hashed, lastName: hashed } },
        integrations: { [canonicalName]: { hashed: true } },
      };
      const result = fetchUserData(message, {}, mapping, destinationName);
      expect(result.fn).toBe(hashed);
      expect(result.ln).toBe(hashed);
    });
  });
});
