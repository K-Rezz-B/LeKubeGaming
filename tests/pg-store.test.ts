import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PgStore } from '../src/repositories/pg-store.ts';

describe('PgStore', () => {
  it('ne lit pas les scores des jeux retirés, encore présents en base', async (t) => {
    const sent: { query: string; params: unknown[] }[] = [];
    t.mock.method(globalThis, 'fetch', async (_url: unknown, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      return Response.json({ rows: [] });
    });
    const store = new PgStore('postgres://u:p@ep-test.example.invalid/db');
    await store.listGroupScores(1, '2026-11-25', '2026-11-25');
    await store.listUserScores(1, 50);
    await store.listPlayDates(1);

    assert.equal(sent.length, 3);
    for (const { query, params } of sent) {
      const index = Number(/s\.game <> ALL \(string_to_array\(\$(\d+), ','\)\)/.exec(query)?.[1]);
      assert.equal(params[index - 1], 'wonderhop,timeguessr');
      assert.equal(params.length, index);
    }
  });
});
