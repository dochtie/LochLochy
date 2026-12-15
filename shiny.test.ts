import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function loadGameExports() {
  const html = fs.readFileSync(path.resolve("index.html"), "utf8");
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, "index.html should contain an inline <script> block");
  const sandbox: Record<string, unknown> = {
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    Date,
    Error,
    JSON,
    console,
    setTimeout,
    clearTimeout,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(match[1], sandbox, { filename: "index.html" });
  const api = sandbox.__loch as Record<string, any>;
  assert.ok(api, "Expected globalThis.__loch exports");
  return api;
}

const game = loadGameExports();

test("all 150 fish have distinct shiny palettes", () => {
  assert.equal(game.FISH.length, 150);
  for (const fish of game.FISH) {
    const normal = game.paletteOf(fish, false);
    const shiny = game.paletteOf(fish, true);
    assert.equal(shiny.shiny, true, `Fish #${fish.id} (${fish.name}) should set shiny=true`);
    assert.notEqual(
      shiny.body,
      normal.body,
      `Fish #${fish.id} (${fish.name}) shiny body color must differ from normal`
    );
    assert.notEqual(
      shiny.back,
      normal.back,
      `Fish #${fish.id} (${fish.name}) shiny back color must differ from normal`
    );
  }
});

test("Loch Lochy Monster shiny chance is extremely rare (1 in 2,000)", () => {
  const boss = game.bossFish();
  assert.equal(boss.boss, true);
  assert.equal(boss.name, "Loch Lochy Monster");

  const normalFish = game.FISH[0];
  const plasticRod = game.RODS.find((r: any) => r.id === "plastic");
  const dragonRod = game.RODS.find((r: any) => r.id === "dragon");
  const yingYangRod = game.RODS.find((r: any) => r.id === "yingyang");

  const normalRate = game.shinyChance(normalFish, plasticRod, 1);
  const bossDragonRate = game.shinyChance(boss, dragonRod, 1);
  const bossYYRate = game.shinyChance(boss, yingYangRod, 1);

  assert.equal(game.BOSS_SHINY_RATE, 1 / 2000);
  assert.equal(bossDragonRate, 1 / 2000);
  assert.ok(bossYYRate <= 0.001, "Boss shiny rate should remain extremely rare even with Ying Yang rod");
  assert.ok(
    normalRate / bossDragonRate > 15,
    "Loch Lochy Monster shiny must be far rarer than normal fish shinies"
  );

  // Deterministic RNG boundary checks
  assert.equal(game.rollShiny(boss, dragonRod, 1, () => 0.00049), true);
  assert.equal(game.rollShiny(boss, dragonRod, 1, () => 0.00051), false);
  assert.equal(game.rollShiny(normalFish, plasticRod, 1, () => 0.001), true);
  assert.equal(game.rollShiny(normalFish, plasticRod, 1, () => 0.5), false);
});

test("shiny fish grant 3x value and shiny monster grants 5x value", () => {
  const rod = game.RODS.find((r: any) => r.id === "emerald");
  const fish = game.FISH[10]; // regular fish
  const boss = game.bossFish();

  const normalVal = game.fishValue(fish, 20, rod, false, false);
  const shinyVal = game.fishValue(fish, 20, rod, false, true);
  assert.ok(
    Math.abs(shinyVal - normalVal * 3) <= 2,
    `Expected shiny fish value (~${normalVal * 3}), got ${shinyVal}`
  );

  const normalBossVal = game.fishValue(boss, 1500, rod, false, false);
  const shinyBossVal = game.fishValue(boss, 1500, rod, false, true);
  assert.equal(shinyBossVal, normalBossVal * 5);
});

test("mathsKind triggers shiny challenge for common shinies and marks shiny flag", () => {
  const commonFish = game.FISH.find((f: any) => f.rarity === "common");
  const rareFish = game.FISH.find((f: any) => f.rarity === "rare");
  const boss = game.bossFish();

  assert.equal(game.mathsKind({ type: "fish", fish: commonFish, lucky: false, shiny: false }), null);
  assert.deepEqual({ ...game.mathsKind({ type: "fish", fish: commonFish, lucky: false, shiny: true }) }, {
    kind: "shiny",
    tier: 0,
    shiny: true,
  });
  assert.deepEqual({ ...game.mathsKind({ type: "fish", fish: rareFish, lucky: false, shiny: true }) }, {
    kind: "rare",
    tier: 0,
    shiny: true,
  });
  assert.deepEqual({ ...game.mathsKind({ type: "fish", fish: boss, lucky: false, shiny: true }) }, {
    kind: "boss",
    tier: 2,
    shiny: true,
  });
});

test("dexSummary tracks unique shinies, total shinies, shiny monster, and per-zone counts", () => {
  const empty = game.dexSummary({}, game.FISH, { shinies: 0, shinyMonsters: 0 });
  assert.equal(empty.total, 150);
  assert.equal(empty.caught, 0);
  assert.equal(empty.shinyCaught, 0);
  assert.equal(empty.shinyPct, 0);
  assert.equal(empty.totalShinies, 0);
  assert.equal(empty.shinyMonster, false);

  const z1Fish = game.FISH.filter((f: any) => f.zone === 1);
  const boss = game.bossFish();
  const dex: Record<number, any> = {
    [z1Fish[0].id]: { count: 4, best: 20, value: 10, shinyCount: 0, shinyBest: 0 },
    [z1Fish[1].id]: { count: 3, best: 25, value: 30, shinyCount: 2, shinyBest: 24 },
    [boss.id]: { count: 1, best: 1600, value: 50000, shinyCount: 1, shinyBest: 1600 },
  };
  const summary = game.dexSummary(dex, game.FISH, { shinies: 3, shinyMonsters: 1 });
  assert.equal(summary.caught, 3);
  assert.equal(summary.shinyCaught, 2);
  assert.equal(summary.shinyPct, 1.3);
  assert.equal(summary.totalShinies, 3);
  assert.equal(summary.shinyMonster, true);
  assert.equal(summary.byZone[1].caught, 2);
  assert.equal(summary.byZone[1].shinyCaught, 1);
  assert.equal(summary.byZone[12].shinyCaught, 1);
});

test("filterDexFish filters accurately across Standard and Shiny Fishdex tabs", () => {
  const z1Fish = game.FISH.filter((f: any) => f.zone === 1);
  const normalOnly = z1Fish[0];
  const withShiny = z1Fish[1];
  const uncaught = z1Fish[2];
  const dex: Record<number, any> = {
    [normalOnly.id]: { count: 2, best: 18, value: 12, shinyCount: 0, shinyBest: 0 },
    [withShiny.id]: { count: 1, best: 22, value: 45, shinyCount: 1, shinyBest: 22 },
  };

  // Shiny tab: "caught" returns only shinies; "uncaught" includes normal-only + never-caught
  const shinyOnly = game.filterDexFish(game.FISH, dex, { tab: "shiny", status: "caught" });
  assert.equal(shinyOnly.length, 1);
  assert.equal(shinyOnly[0].id, withShiny.id);

  const missingShinies = game.filterDexFish(game.FISH, dex, { tab: "shiny", status: "uncaught" });
  assert.equal(missingShinies.length, 149);
  assert.ok(missingShinies.some((f: any) => f.id === normalOnly.id));
  assert.ok(!missingShinies.some((f: any) => f.id === withShiny.id));

  // Standard tab: "caught" returns both normalOnly and withShiny
  const standardCaught = game.filterDexFish(game.FISH, dex, { tab: "normal", status: "caught" });
  assert.equal(standardCaught.length, 2);

  // Search works for known normal fish in Shiny tab, and hides completely uncaught fish
  const searchKnown = game.filterDexFish(game.FISH, dex, {
    tab: "shiny",
    zone: 1,
    query: normalOnly.name.slice(0, 5),
  });
  assert.ok(searchKnown.some((f: any) => f.id === normalOnly.id));

  const searchUnknown = game.filterDexFish(game.FISH, dex, {
    tab: "shiny",
    zone: 1,
    query: uncaught.name,
  });
  assert.equal(searchUnknown.length, 0);
});

