import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/utils/assetEnvironments.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exports = {};
vm.runInNewContext(code, { exports });
const { normalizeProductEnvs, getUnconfiguredEnvs, getEnvDisplayName } = exports;
const plain = (value) => JSON.parse(JSON.stringify(value));

test('normalizeProductEnvs handles array and { data } responses and deduplicates slugs', () => {
  const fromArray = normalizeProductEnvs([
    { slug: 'dev', env_name: 'Development' },
    { slug: 'stg', name: 'Staging' },
    { slug: 'dev', env_name: 'Duplicate Dev' },
    { slug: '' },
    null,
  ]);
  assert.deepEqual(plain(fromArray), [
    { slug: 'dev', env_name: 'Development' },
    { slug: 'stg', name: 'Staging' },
  ]);

  const fromWrapped = normalizeProductEnvs({
    data: [{ slug: 'prd', env_name: 'Production' }],
  });
  assert.deepEqual(plain(fromWrapped), [{ slug: 'prd', env_name: 'Production' }]);
});

test('getUnconfiguredEnvs returns only product environments missing from the asset', () => {
  const productEnvs = [
    { slug: 'dev', env_name: 'Development' },
    { slug: 'stg', env_name: 'Staging' },
    { slug: 'prd', env_name: 'Production' },
  ];

  assert.deepEqual(
    plain(getUnconfiguredEnvs(productEnvs, [{ slug: 'dev' }])),
    [
      { slug: 'stg', env_name: 'Staging' },
      { slug: 'prd', env_name: 'Production' },
    ],
  );

  assert.deepEqual(
    plain(getUnconfiguredEnvs(productEnvs, [{ slug: 'dev' }, { slug: 'stg' }, { slug: 'prd' }])),
    [],
  );

  assert.deepEqual(plain(getUnconfiguredEnvs(productEnvs, undefined)), productEnvs);
});

test('getEnvDisplayName prefers env_name, then name, then slug', () => {
  assert.equal(getEnvDisplayName({ slug: 'dev', env_name: 'Development', name: 'Dev' }), 'Development');
  assert.equal(getEnvDisplayName({ slug: 'stg', name: 'Staging' }), 'Staging');
  assert.equal(getEnvDisplayName({ slug: 'prd' }), 'prd');
});
