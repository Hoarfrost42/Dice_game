import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const projectRoot = "D:\\Web_game";
const indexHtmlPath = path.join(projectRoot, "index.html");

function loadDemoApi() {
  const html = fs.readFileSync(indexHtmlPath, "utf8");
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/i);
  assert.ok(scriptMatch, "index.html 应包含一个内联脚本");

  const context = {
    document: {
      addEventListener() {},
    },
    btoa: globalThis.btoa,
    atob: globalThis.atob,
    Buffer: globalThis.Buffer,
    TextEncoder: globalThis.TextEncoder,
    TextDecoder: globalThis.TextDecoder,
    console,
    setTimeout() {
      return 0;
    },
    clearTimeout() {},
    requestAnimationFrame(callback) {
      return callback();
    },
    addEventListener() {},
  };
  context.window = context;
  context.globalThis = context;

  vm.createContext(context);
  vm.runInContext(scriptMatch[1], context, { filename: "index-inline-script.js" });
  assert.ok(context.DiceSequenceDemo, "内联脚本应暴露 DiceSequenceDemo");
  return context.DiceSequenceDemo;
}

const demoApi = loadDemoApi();

test("单文件约束：index.html 不依赖外部 CSS/JS/图片/字体", () => {
  const html = fs.readFileSync(indexHtmlPath, "utf8");
  assert.match(html, /<style>/i);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  assert.doesNotMatch(html, /<link[^>]+href=/i);
  assert.doesNotMatch(html, /\burl\((?!["']?data:)/);
});

test("初始状态严格匹配计划书", () => {
  const state = demoApi.createInitialState();

  assert.deepEqual(Array.from(state.diceSequence), [2, 5, 1, 4, 3, 6]);
  assert.deepEqual(Array.from(state.diceFaceLevels), [0, 0, 0, 0, 0, 0]);
  assert.equal(state.totalFaceUpgradeLevel, 0);
  assert.equal(state.currentFaceIndex, 0);
  assert.equal(state.rollInterval, 1);
  assert.equal(state.rollSpeedLevel, 0);
  assert.equal(state.dicePosition, 0);
  assert.equal(state.diceDirection, 1);
  assert.equal(state.wave, 1);
  assert.equal(state.enemyHpMax, 30);
  assert.equal(state.enemyHp, 30);
  assert.equal(state.gold, 0);
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        state.cells.map((cell) => ({
          type: cell.type,
          baseDamage: cell.baseDamage,
          threshold: cell.threshold,
          damage: cell.damage,
          charge: cell.charge,
        })),
      ),
    ),
    [
      { type: "blade", baseDamage: 5, threshold: 3, damage: 5, charge: 0 },
      { type: "crossbow", baseDamage: 12, threshold: 8, damage: 12, charge: 0 },
      { type: "hammer", baseDamage: 30, threshold: 15, damage: 30, charge: 0 },
    ],
  );
});

test("3 格路径：骰子按钟摆式来回移动", () => {
  const state = demoApi.createInitialState();
  const positions = [];

  for (let index = 0; index < 8; index += 1) {
    demoApi.runTick(state);
    positions.push(state.dicePosition);
  }

  assert.deepEqual(positions, [1, 2, 1, 0, 1, 2, 1, 0]);
});

test("6 格路径：解锁后路径会扩展成完整的来回序列", () => {
  const state = demoApi.createInitialState();
  state.gold = 5000;

  assert.equal(demoApi.unlockCell(state, 4).ok, true);
  assert.equal(demoApi.unlockCell(state, 5).ok, true);
  assert.equal(demoApi.unlockCell(state, 6).ok, true);

  const positions = [];
  for (let index = 0; index < 10; index += 1) {
    demoApi.runTick(state);
    positions.push(state.dicePosition);
  }

  assert.deepEqual(positions, [1, 2, 3, 4, 5, 4, 3, 2, 1, 0]);
});

test("骰面翻转顺序固定，顶面值等于基础值 + 面升级值", () => {
  const state = demoApi.createInitialState();
  state.diceFaceLevels[1] = 3;
  const faceValues = [];

  for (let index = 0; index < 7; index += 1) {
    demoApi.runTick(state);
    faceValues.push(demoApi.getCurrentFaceValue(state));
  }

  assert.deepEqual(faceValues, [8, 1, 4, 3, 6, 2, 8]);
});

test("武器达到阈值后会按阈值循环扣除充能并多次发射", () => {
  const state = demoApi.createInitialState();
  state.cells[0].threshold = 2;
  state.cells[0].charge = 6;

  const effects = demoApi.tryFire(state, 0);

  assert.equal(state.cells[0].charge, 0);
  assert.equal(state.enemyHp, 15);
  assert.equal(
    effects.filter((effect) => effect.kind === "fire" && effect.cellIndex === 0).length,
    3,
  );
});

test("重锤溢出的余数会保留到下次 tick", () => {
  const state = demoApi.createInitialState();
  state.cells[2].charge = 16;

  demoApi.tryFire(state, 2);

  assert.equal(state.cells[2].charge, 1);
  assert.equal(state.wave, 2);
  assert.equal(state.enemyHp, state.enemyHpMax);
});

test("连弩链最多触发 5 层，第 6 层连弩只发射不再继续加充能", () => {
  const state = demoApi.createInitialState();
  state.cells = Array.from({ length: 6 }, () => {
    const crossbowCell = demoApi.createWeaponCell("crossbow");
    crossbowCell.threshold = 2;
    crossbowCell.damage = 1;
    return crossbowCell;
  });
  state.enemyHp = 1000;
  state.enemyHpMax = 1000;
  state.cells[0].charge = 2;

  demoApi.tryFire(state, 0);

  assert.equal(state.cells[0].charge, 0);
  assert.equal(state.cells[1].charge, 0);
  assert.equal(state.cells[2].charge, 0);
  assert.equal(state.cells[3].charge, 0);
  assert.equal(state.cells[4].charge, 0);
  assert.equal(state.cells[5].charge, 0);
  assert.equal(state.enemyHp, 358);
});

test("同一把连弩自己的溢出循环不受 depth 限制", () => {
  const state = demoApi.createInitialState();
  state.cells = [
    demoApi.createWeaponCell("crossbow"),
    demoApi.createWeaponCell("blade"),
    demoApi.createWeaponCell("hammer"),
  ];
  state.enemyHp = 1000;
  state.enemyHpMax = 1000;
  state.cells[0].threshold = 2;
  state.cells[0].damage = 10;
  state.cells[0].charge = 6;

  const effects = demoApi.tryFire(state, 0, 6);

  assert.equal(state.cells[0].charge, 0);
  assert.equal(
    effects.filter((effect) => effect.kind === "fire" && effect.cellIndex === 0).length,
    3,
  );
  assert.equal(state.cells[1].charge, 0);
  assert.equal(state.cells[2].charge, 0);
  assert.equal(state.enemyHp, 970);
});

test("敌人与金币公式严格匹配计划书", () => {
  assert.equal(demoApi.enemyHpFormula(1), 30);
  assert.equal(demoApi.enemyHpFormula(5), 99);
  assert.equal(demoApi.enemyHpFormula(10), 446);

  assert.equal(demoApi.goldRewardFormula(1), 25);
  assert.equal(demoApi.goldRewardFormula(5), 144);
  assert.equal(demoApi.goldRewardFormula(10), 1290);
});

test("升级公式、阈值下限、滚速下限都按规则生效", () => {
  const state = demoApi.createInitialState();
  state.gold = 1_000_000;

  assert.equal(demoApi.getWeaponDamageUpgradeCost(0), 10);
  assert.equal(demoApi.getWeaponThresholdUpgradeCost(0), 15);
  assert.equal(demoApi.getDiceFaceUpgradeCost(0), 20);
  assert.equal(demoApi.getRollSpeedUpgradeCost(0), 100);

  assert.equal(demoApi.upgradeWeaponDamage(state, 0).ok, true);
  assert.equal(state.cells[0].damage, 7.5);

  assert.equal(demoApi.upgradeWeaponThreshold(state, 0).ok, true);
  assert.equal(state.cells[0].threshold, 2);
  assert.equal(demoApi.upgradeWeaponThreshold(state, 0).ok, false);
  assert.equal(state.cells[0].threshold, 2);

  assert.equal(demoApi.upgradeDiceFace(state, 5).ok, true);
  assert.equal(demoApi.getCurrentFaceValue(state, 5), 7);
  assert.equal(state.totalFaceUpgradeLevel, 1);

  const sharedFaceCost = demoApi.getDiceFaceUpgradeCost(state.totalFaceUpgradeLevel);
  assert.equal(demoApi.upgradeDiceFace(state, 0).ok, true);
  assert.equal(state.totalFaceUpgradeLevel, 2);
  assert.equal(sharedFaceCost, 36);

  while (state.rollInterval > 0.2) {
    assert.equal(demoApi.upgradeRollSpeed(state).ok, true);
  }
  assert.equal(state.rollInterval, 0.2);
  assert.equal(demoApi.upgradeRollSpeed(state).ok, false);
});

test("解锁后新增武器实例独立升级，不影响旧格子", () => {
  const state = demoApi.createInitialState();
  state.gold = 10000;

  assert.equal(demoApi.unlockCell(state, 4).ok, true);
  assert.equal(demoApi.unlockCell(state, 5).ok, true);
  assert.equal(demoApi.unlockCell(state, 6).ok, true);
  assert.deepEqual(
    Array.from(state.cells, (cell) => cell.type),
    ["blade", "crossbow", "hammer", "blade", "crossbow", "hammer"],
  );

  const firstBladeDamage = state.cells[0].damage;
  assert.equal(demoApi.upgradeWeaponDamage(state, 3).ok, true);
  assert.equal(state.cells[3].damage, 7.5);
  assert.equal(state.cells[0].damage, firstBladeDamage);
});

test("存档码可以完整往返恢复当前进度", () => {
  const state = demoApi.createInitialState();
  state.gold = 4321;
  state.wave = 8;
  state.enemyHpMax = demoApi.enemyHpFormula(state.wave);
  state.enemyHp = 77;
  state.currentFaceIndex = 4;
  state.rollInterval = 0.4;
  state.rollSpeedLevel = 4;
  state.totalFaceUpgradeLevel = 10;
  state.dicePosition = 2;
  state.diceDirection = -1;
  state.diceFaceLevels = [1, 0, 2, 3, 0, 4];
  state.cells[0].charge = 2;
  state.cells[1].charge = 7;
  state.cells[2].damage = 45;
  state.cells[2].baseDamage = 30;
  state.cells[2].damageLevel = 1;
  demoApi.unlockCell(state, 4);
  state.cells[3].charge = 5;
  state.cells[3].threshold = 2;
  state.cells[3].thresholdLevel = 1;

  const saveCode = demoApi.encodeSaveState(state);
  const restoredState = demoApi.decodeSaveState(saveCode);

  assert.match(saveCode, /^DSQ1\.[0-9a-f]{8}\./);
  assert.deepEqual(
    JSON.parse(JSON.stringify(demoApi.serializeState(restoredState))),
    JSON.parse(JSON.stringify(demoApi.serializeState(state))),
  );
});

test("读档会原地回填到当前状态对象", () => {
  const currentState = demoApi.createInitialState();
  const sourceState = demoApi.createInitialState();

  sourceState.gold = 888;
  sourceState.wave = 6;
  sourceState.enemyHpMax = demoApi.enemyHpFormula(sourceState.wave);
  sourceState.enemyHp = 123;
  sourceState.rollInterval = 0.4;
  sourceState.rollSpeedLevel = 4;
  sourceState.totalFaceUpgradeLevel = 6;
  demoApi.unlockCell(sourceState, 4);
  sourceState.cells[3].damage = 17.5;
  sourceState.cells[3].damageLevel = 1;

  const restoredState = demoApi.decodeSaveState(demoApi.encodeSaveState(sourceState));
  const returnedState = demoApi.applyStateInPlace(currentState, restoredState);

  assert.equal(returnedState, currentState);
  assert.equal(currentState.gold, 838);
  assert.equal(currentState.wave, 6);
  assert.equal(currentState.enemyHp, 123);
  assert.equal(currentState.rollInterval, 0.4);
  assert.equal(currentState.totalFaceUpgradeLevel, 6);
  assert.equal(currentState.cells.length, 4);
  assert.equal(currentState.cells[3].damage, 17.5);
});
