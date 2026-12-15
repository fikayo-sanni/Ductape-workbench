import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const hook = fs.readFileSync(new URL('../src/hooks/useIconSidebarNavigation.ts', import.meta.url), 'utf8');
const layout = fs.readFileSync(new URL('../src/components/WorkbenchLayout.tsx', import.meta.url), 'utf8');
const store = fs.readFileSync(new URL('../src/stores/workbench-store.ts', import.meta.url), 'utf8');

const items = [...hook.matchAll(/^  \{ id: '([a-z]+)', icon: \w+, label: '[^']+', section: '(primary|secondary)' \},$/gm)].map((m) => ({ id: m[1], section: m[2] }));

test('the first four items in the icon sidebar are Products, Apps, Cloud, and Work in that order', () => {
  assert.deepEqual(items.slice(0, 4).map((i) => i.id), ['products', 'apps', 'cloud', 'work']);
  assert.ok(items.slice(0, 4).every((i) => i.section === 'primary'), 'all four sit at the top, above the divider');
  assert.equal(new Set(items.map((i) => i.id)).size, items.length, 'no item is listed twice');
  assert.ok(items.length >= 10, 'every other item is still there');
});

test('the workbench lands on the dashboard on opening, after a workspace switch and after a fresh login', () => {
  assert.match(layout, /hasHydrated/, 'only once the saved tabs have loaded');
  assert.match(layout, /navigate\('dashboard'\)/);
  assert.match(layout, /landingKey\(user\?\._id, currentWorkspaceId\)/, 'keyed on the person and the workspace, so a change of either lands again');
  assert.match(layout, /shouldOpenDashboard\(shownFor\.current/);
  assert.match(layout, /landing === null\) \{ shownFor\.current = null/, 'signing out resets it, so the next login lands again');
});

test('the dashboard tab is placed before every other tab', () => {
  assert.match(store, /tabs: \[newDashboardTab, \.\.\.state\.tabs\]/);
});

test('the saved-tabs flag cannot be broken by a callback that refers to the store while it is being created', () => {
  // A rehydration callback that calls useWorkbenchStore.setState runs while the store is still being created, throws, and stops zustand
  // ever reporting that hydration finished, so the dashboard never opened on login or after a workspace switch.
  assert.doesNotMatch(store, /onRehydrateStorage/);
  assert.doesNotMatch(store, /_hasHydrated/);
  assert.match(layout, /useWorkbenchStore\.persist\.hasHydrated\(\)/, 'the layout asks zustand itself');
  assert.match(layout, /useWorkbenchStore\.persist\.onFinishHydration/);
});
