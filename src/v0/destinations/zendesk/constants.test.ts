import { readFileSync } from 'fs';
import { join } from 'path';

const frameworkFiles = [
  'routerTransform',
  'identify',
  'group',
  'track',
  'delivery',
  'lookup',
  'utils',
  'types',
  'constants',
];

it.each(frameworkFiles)('%s has no dependency on the legacy Zendesk modules', (file) => {
  const source = readFileSync(join(__dirname, `${file}.ts`), 'utf8');
  expect(source).not.toMatch(
    /(?:from\s+|require\()\s*['"]\.\/(?:config|util|transform)(?:\.[^'"]+)?['"]/,
  );
});
