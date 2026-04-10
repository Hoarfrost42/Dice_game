# 🎲 《骰行天下》—— 完整模块化开发方案 (v4)

## 一、架构总览

### 1.1 2.5D 视角评估

| 方面 | 2D 俯视 | 2.5D 等轴 |
|---|---|---|
| 开发难度 | ★★☆ | ★★★★☆ |
| 额外工作量 | 基准 | +30~40% 渲染层工作 |
| 坐标转换 | 无需 | 需要屏幕↔逻辑坐标互转 |
| 深度排序 | 无需 | 需要 Z-order 管理 |
| 点击检测 | 简单矩形 | 菱形区域判定 |
| 视觉效果 | 简洁 | 更有立体感 |

> [!IMPORTANT]
> **建议方案**：Phase 1-2 先用 **2D 俯视**快速验证核心玩法，渲染层通过 `Camera` 模块抽象坐标系统。等核心玩法调通后，只需替换 `Camera` 的投影矩阵即可切换到 2.5D，**不影响任何游戏逻辑代码**。

### 1.2 模块依赖图

```mermaid
graph TD
    MAIN[main.js 入口] --> GL[GameLoop]
    MAIN --> UI[UIManager]
    
    GL --> GS[GameState]
    GL --> RD[Renderer]
    
    GS --> DICE[DiceModule]
    GS --> BOARD[BoardModule]
    GS --> BATTLE[BattleModule]
    GS --> GATHER[GatherModule]
    GS --> UPG[UpgradeModule]
    GS --> SKILL[SkillModule]
    
    RD --> CAM[Camera]
    RD --> BR[BoardRenderer]
    RD --> DR[DiceRenderer]
    RD --> MR[MonsterRenderer]
    RD --> PR[ProjectileRenderer]
    RD --> DNR[DmgNumberRenderer]
    RD --> FX[ParticleSystem]
    
    EB[EventBus] -.->|全局事件总线| GS
    EB -.-> BATTLE
    EB -.-> GATHER
    EB -.-> UPG
    EB -.-> UI
    EB -.-> RD
```

### 1.3 核心解耦原则

所有模块间通过 **EventBus（发布/订阅）** 通信，禁止直接引用其他模块实例：

```javascript
// ❌ 紧耦合
battle.onMonsterKill = () => { gather.addGold(10); }

// ✅ EventBus 解耦
EventBus.emit('monster:killed', { reward: 10 });
// gather 模块自己订阅
EventBus.on('monster:killed', (data) => { this.addResource('gold', data.reward); });
```

---

## 二、项目结构

```
d:\Web_game\
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── main.js                 # 入口：初始化所有模块
│   ├── lib/
│   │   └── break_eternity.js   # 大数库
│   ├── core/
│   │   ├── EventBus.js         # 事件总线
│   │   ├── GameState.js        # 全局状态容器
│   │   ├── GameLoop.js         # 主循环（update/render）
│   │   ├── SaveManager.js      # 存档（LocalStorage）
│   │   └── Config.js           # 常量/配置表
│   ├── dice/
│   │   ├── DiceModel.js        # 骰子数据模型
│   │   ├── DiceRoller.js       # 翻滚逻辑 + 自动掷骰
│   │   └── DiceUpgrade.js      # 骰面升级 + 上限突破
│   ├── board/
│   │   ├── BoardModel.js       # 棋盘数据（路径/格子）
│   │   ├── TileTypes.js        # 格子类型定义
│   │   └── BoardExpander.js    # 棋盘扩展逻辑
│   ├── battle/
│   │   ├── WeaponBase.js       # 武器基类
│   │   ├── WeaponFactory.js    # 武器创建工厂
│   │   ├── WeaponEvolution.js  # 品质进化系统
│   │   ├── Projectile.js       # 投掷物
│   │   ├── Monster.js          # 怪物模型
│   │   ├── MonsterSpawner.js   # 波次生成器
│   │   ├── DamageCalc.js       # 伤害公式计算器
│   │   └── CoreEntity.js       # 被保护的核心
│   ├── gather/
│   │   ├── ResourceManager.js  # 资源增减/查询
│   │   ├── GatherTile.js       # 采集格逻辑
│   │   └── Worker.js           # 自动采集工人
│   ├── upgrade/
│   │   ├── TechTree.js         # 科技树状态与逻辑
│   │   ├── TechNode.js         # 科技节点定义
│   │   ├── PrestigeManager.js  # 声望/超越/觉醒
│   │   └── Shop.js             # 武器商店
│   ├── skill/
│   │   ├── SkillManager.js     # 技能管理
│   │   └── SkillDefs.js        # 技能定义表
│   ├── render/
│   │   ├── Renderer.js         # 渲染主调度
│   │   ├── Camera.js           # 坐标系统（2D/2.5D切换点）
│   │   ├── BoardRenderer.js    # 棋盘绘制
│   │   ├── DiceRenderer.js     # 骰子绘制+动画
│   │   ├── MonsterRenderer.js  # 怪物绘制
│   │   ├── ProjectileRenderer.js # 投掷物动画
│   │   ├── DmgNumberRenderer.js  # 飘字伤害数字
│   │   ├── ParticleSystem.js   # 粒子特效
│   │   └── SpriteSheet.js      # 精灵图管理
│   └── ui/
│       ├── UIManager.js        # UI 面板管理
│       ├── ResourcePanel.js    # 资源显示
│       ├── WeaponPanel.js      # 武器信息/升级
│       ├── TechTreePanel.js    # 科技树 UI
│       ├── PrestigePanel.js    # 声望 UI
│       └── SkillBar.js         # 技能栏
└── assets/
    └── sprites/
```

---

## 三、各模块详细设计

### 3.1 core/ — 基础设施层

#### EventBus.js
| 职责 | 全局事件发布/订阅，模块间唯一通信方式 |
|---|---|
| **对外接口** | `on(event, callback)`, `off(event, callback)`, `emit(event, data)` |
| **事件命名** | `模块:动作` 格式，如 `dice:rolled`, `monster:killed`, `resource:changed` |

#### GameState.js
| 职责 | 持有所有模块的状态引用，提供统一存取 |
|---|---|
| **对外接口** | `getModule(name)`, `serialize()`, `deserialize(data)` |
| **持有** | dice, board, battle, gather, upgrade, skill 各模块的 state |

#### GameLoop.js
| 职责 | requestAnimationFrame 驱动，分发 update 和 render |
|---|---|
| **对外接口** | `start()`, `stop()`, `setSpeed(multiplier)` |
| **流程** | `calcDelta → update(dt) → render(dt) → requestAnimationFrame` |

#### SaveManager.js
| 职责 | 存档/读档/导出/导入 |
|---|---|
| **对外接口** | `save()`, `load()`, `exportBase64()`, `importBase64(str)` |
| **自动存档** | 每 30 秒自动调用 `save()` |

#### Config.js
| 职责 | 所有游戏常量/配置表/平衡数值 |
|---|---|
| **内容** | 武器表、怪物表、科技树表、资源表、Softcap 参数、Scaling 参数 |

---

### 3.2 dice/ — 骰子模块

#### DiceModel.js
| 职责 | 骰子的核心数据：六面点数、朝向、位置 |
|---|---|
| **关键属性** | `faces[6]`(Decimal), `orientation{top,front,right}`, `position{pathIndex}`, `maxPoints`(初始6,可突破) |
| **对外接口** | `getTopFace()`, `setFace(index, value)`, `getOrientation()` |

> 骰面点数使用 Decimal 类型，支持突破 6 点上限到任意大数。

#### DiceRoller.js
| 职责 | 翻滚逻辑、自动掷骰控制 |
|---|---|
| **对外接口** | `rollOnce()`, `enableAutoRoll(interval)`, `disableAutoRoll()` |
| **发出事件** | `dice:rolled → { topFace, position, tileType }` |
| **翻滚算法** | 根据前进方向旋转 orientation 映射（4方向旋转矩阵） |

#### DiceUpgrade.js
| 职责 | 骰面点数升级和上限突破 |
|---|---|
| **对外接口** | `upgradeFace(faceIndex)`, `upgradeMaxPoints()`, `getCost(type)` |
| **监听事件** | `resource:changed`（检查是否可升级） |
| **发出事件** | `dice:upgraded → { faceIndex, newValue }` |
| **上限突破** | 消耗威望点提升 maxPoints（6→9→12→...），声望后保留 |

---

### 3.3 board/ — 棋盘模块

#### BoardModel.js
| 职责 | 回字形路径生成与格子数据管理 |
|---|---|
| **关键属性** | `layers`(层数), `path[]`(有序格子), `tiles[]`(格子详情) |
| **对外接口** | `getPath()`, `getTile(index)`, `setTileType(index, type)`, `getSize()` |

**路径生成算法**：

```
Layer 1 (2×2内框): 8格回字
  (0,0)→(1,0)→(2,0)→(2,1)→(2,2)→(1,2)→(0,2)→(0,1)→回到(0,0)

Layer 2 (4×4外框): 16格
  向外扩展一圈...

通用公式: 第N层 = (2+2N)×4 - 4 = 8N 格
总格数 = Σ(8k) for k=1..layers = 4×layers×(layers+1)
```

#### TileTypes.js
| 职责 | 格子类型注册表 |
|---|---|
| **战斗模式** | `weapon`(武器格), `trap`(陷阱格), `buff`(增幅格), `boss`(Boss格) |
| **采集模式** | `grain`(粮田), `wood`(伐木), `stone`(采石), `mineral`(矿洞), `rare`(稀有格) |

#### BoardExpander.js
| 职责 | 扩展棋盘层数 |
|---|---|
| **对外接口** | `expand()`, `getCost()` |
| **发出事件** | `board:expanded → { newLayers, newTileCount }` |

---

### 3.4 battle/ — 战斗模块

#### WeaponBase.js
| 职责 | 武器基类，定义通用属性和行为 |
|---|---|
| **属性** | `type`, `quality`(白/绿/蓝/紫/橙), `level`(Decimal), `baseDamage`(Decimal), `attackSpeed`, `traits[]` |
| **对外接口** | `getDamage()`, `getAttackSpeed()`, `canAttack(target)` |

#### WeaponFactory.js
| 职责 | 根据类型和品质创建武器实例 |
|---|---|
| **对外接口** | `create(type, quality)` → WeaponBase 实例 |
| **支持类型** | `knife`, `bow`, `bomb`, `iceLance`, `lightning` |

#### WeaponEvolution.js
| 职责 | 武器品质进化（白→绿→蓝→紫→橙） |
|---|---|
| **对外接口** | `canEvolve(weapon)`, `evolve(weapon)`, `getEvolveCost(weapon)` |
| **发出事件** | `weapon:evolved → { weapon, newQuality }` |
| **合成规则** | 紫色 = 2 把同类蓝色合成；橙色 = 紫色 + Boss蓝图 + 💎宝石 |

#### Projectile.js
| 职责 | 投掷物飞行与命中判定 |
|---|---|
| **属性** | `origin`, `target`, `speed`, `damage`, `traits`(穿透/AOE/连锁) |
| **对外接口** | `update(dt)`, `hasHit()`, `isExpired()` |

#### Monster.js
| 职责 | 怪物数据模型 |
|---|---|
| **属性** | `type`, `hp`(Decimal), `maxHp`(Decimal), `damage`(Decimal), `defense`, `position`, `effects[]` |
| **对外接口** | `takeDamage(amount)`, `isDead()`, `applyEffect(effect)` |
| **发出事件** | `monster:killed → { reward, position }` |

#### MonsterSpawner.js
| 职责 | 波次管理与怪物生成 |
|---|---|
| **对外接口** | `getCurrentWave()`, `getMonsters()`, `nextWave()` |
| **Scaling** | 每波 HP ×1.15, 伤害 ×1.1, 每 10 波出精英(×5), 每 25 波出 Boss(×20) |
| **发出事件** | `wave:start`, `wave:clear`, `boss:spawn` |

#### DamageCalc.js
| 职责 | **中央伤害公式计算器**（最关键的数值模块） |
|---|---|
| **对外接口** | `calcDamage(weapon, target, modifiers) → { damage, isCrit, damageType }` |

**完整 DPS 公式**：

```
finalDamage = weapon.baseDamage
  × (1 + weapon.level × 0.5)              // 局内武器等级（加算，声望清零）
  × diceFaceMultiplier(topFace)            // 骰面点数倍率: topFace × 0.5
  × techTree.getMultiplier('attack')       // 科技树攻击分支（乘算，声望保留）
  × prestige.getGlobalMultiplier()         // 声望全局倍率（永久累积）
  × weaponQualityMultiplier(quality)       // 品质倍率: 白1/绿2/蓝4/紫8/橙20
  × (isCrit ? critMultiplier : 1)          // 暴击倍率

Softcap:
  weapon.level > 25 → 超过部分效果 ×0.5 (Super)
  weapon.level > 100 → 超过部分效果 ×0.25 (Hyper)
  科技树可推迟 Softcap 起始点
```

#### CoreEntity.js
| 职责 | 被保护核心的血量管理 |
|---|---|
| **属性** | `hp`(Decimal), `maxHp`(Decimal), `armor`, `regenPerLoop` |
| **对外接口** | `takeDamage(amount)`, `heal(amount)`, `isDestroyed()` |
| **监听** | `wave:start` → 怪物对核心造伤 |

---

### 3.5 gather/ — 采集模块

#### ResourceManager.js
| 职责 | 所有资源的增删查 |
|---|---|
| **资源类型** | `grain`, `wood`, `stone`, `mineral`, `gem`, `prestige`, `transcend` |
| **对外接口** | `add(type, amount)`, `spend(type, amount)`, `canAfford(type, amount)`, `getAmount(type)` |
| **发出事件** | `resource:changed → { type, amount, delta }` |

#### GatherTile.js
| 职责 | 骰子经过采集格时的产出计算 |
|---|---|
| **对外接口** | `calcYield(tileType, diceFace, modifiers) → Decimal` |
| **公式** | `base × diceFace × techTree.getMultiplier('gather') × prestige.mult` |

#### Worker.js
| 职责 | 自动采集工人（离线收益） |
|---|---|
| **对外接口** | `assignWorker(tileIndex)`, `calcOfflineYield(seconds)` |
| **效率** | 在线 100%，离线 50%（科技树可提升到 80%） |

---

### 3.6 upgrade/ — 升级模块

#### TechTree.js
| 职责 | 科技树四大分支的状态管理 |
|---|---|
| **对外接口** | `unlock(branch, tier)`, `isUnlocked(branch, tier)`, `getMultiplier(branch)`, `getMaxTier()`, `reset()` |
| **声望后保留** | `reset()` 仅在超越时被调用 |
| **监听** | `prestige:complete` → 更新可用层级 |

#### TechNode.js
| 职责 | 单个科技节点的定义 |
|---|---|
| **数据结构** | `{ id, branch, tier, name, description, cost, multiplierType, multiplierValue, prerequisite }` |

#### PrestigeManager.js
| 职责 | 三层声望系统（声望/超越/觉醒） |
|---|---|
| **对外接口** | `canPrestige()`, `doPrestige()`, `getPrestigeGain()`, `getPrestigeCount()`, `getGlobalMultiplier()` |
| **声望公式** | `威望点 = floor(wave / 50) × (1 + log10(totalDamageDealt))` |
| **发出事件** | `prestige:complete → { level, count, multiplier }` |
| **重置范围** | 声望：局内升级/资源/棋盘/武器等级 → 保留：科技树/骰面上限/武器解锁 |

#### Shop.js
| 职责 | 武器购买、升级、进化的入口 |
|---|---|
| **对外接口** | `buyWeapon(type)`, `upgradeWeapon(weapon)`, `getUpgradeCost(weapon)` |
| **监听** | `resource:changed` |

---

### 3.7 skill/ — 技能模块

#### SkillManager.js
| 职责 | 技能冷却、释放、自动化 |
|---|---|
| **对外接口** | `useSkill(id)`, `isReady(id)`, `enableAutoUse(id)`, `update(dt)` |
| **发出事件** | `skill:used → { id, effect }` |

#### SkillDefs.js
| 职责 | 技能配置表 |
|---|---|
| **数据** | `{ id, name, cooldown, effect, unlockCondition }` |

---

### 3.8 render/ — 渲染模块

#### Renderer.js
| 职责 | Canvas 渲染主调度，按顺序调用子渲染器 |
|---|---|
| **对外接口** | `render(dt, gameState)` |
| **渲染顺序** | 背景 → 棋盘 → 怪物 → 骰子 → 投掷物 → 粒子 → 伤害数字 → UI |

#### Camera.js
| 职责 | **坐标转换抽象层**（2D/2.5D 切换点） |
|---|---|
| **对外接口** | `logicToScreen(x, y)`, `screenToLogic(sx, sy)`, `setProjection(type)` |
| **初期** | `type='2d'`，直接映射 |
| **后期** | `type='iso'`，等轴投影: `sx = (x-y)×tileW/2`, `sy = (x+y)×tileH/2` |

#### DmgNumberRenderer.js
| 职责 | 浮动伤害数字动画 |
|---|---|
| **效果** | 白字(普通)、金色放大(暴击)、红色(弱点)、绿色(治疗) |
| **动画** | 弹出 → 上浮 → 淡出，持续 0.8s |

#### ParticleSystem.js
| 职责 | 通用粒子特效 |
|---|---|
| **用途** | 武器射击火花、怪物死亡爆炸、声望重置全屏特效 |

---

### 3.9 ui/ — 界面模块

#### UIManager.js
| 职责 | 管理所有 UI 面板的显隐与更新 |
|---|---|
| **对外接口** | `showPanel(name)`, `hidePanel(name)`, `update(dt)` |
| **监听** | 各种 `resource:changed`, `wave:start` 等事件自动更新 |

> UI 使用 HTML/CSS（DOM）而非 Canvas 绘制，与游戏渲染层分离，便于样式调整。

---

## 四、事件总线 — 完整事件清单

| 事件名 | 触发者 | 携带数据 | 监听者 |
|---|---|---|---|
| `dice:rolled` | DiceRoller | `{topFace, pathIndex, tileType}` | Battle, Gather, Renderer |
| `dice:upgraded` | DiceUpgrade | `{faceIndex, newValue}` | UIManager |
| `monster:killed` | Monster | `{reward, monsterId}` | ResourceManager, Renderer |
| `monster:damaged` | DamageCalc | `{damage, isCrit, position}` | DmgNumberRenderer |
| `wave:start` | MonsterSpawner | `{waveNum, monsters[]}` | UIManager, CoreEntity |
| `wave:clear` | MonsterSpawner | `{waveNum, reward}` | UIManager, PrestigeManager |
| `resource:changed` | ResourceManager | `{type, amount, delta}` | UIManager, Shop, DiceUpgrade |
| `weapon:evolved` | WeaponEvolution | `{weapon, newQuality}` | UIManager, Renderer |
| `prestige:complete` | PrestigeManager | `{count, multiplier}` | TechTree, GameState, UIManager |
| `board:expanded` | BoardExpander | `{newLayers}` | BoardRenderer, UIManager |
| `skill:used` | SkillManager | `{id, effect}` | Renderer, Battle |
| `mode:switched` | UIManager | `{mode: 'battle'/'gather'}` | Board, Battle, Gather |
| `core:damaged` | CoreEntity | `{currentHp, damage}` | UIManager |
| `core:destroyed` | CoreEntity | `{}` | GameLoop (暂停) |

---

## 五、分阶段开发计划

### Phase 1：MVP 可交互（骰子 + 棋盘）

| 文件 | 工作内容 |
|---|---|
| `index.html` | Canvas + 基础 UI 容器 |
| `style.css` | 暗色主题 + 布局 |
| `core/EventBus.js` | 事件总线 |
| `core/GameLoop.js` | 主循环 |
| `core/GameState.js` | 状态容器（简化版） |
| `core/Config.js` | 基础配置 |
| `dice/DiceModel.js` | 骰子数据 |
| `dice/DiceRoller.js` | 翻滚逻辑（手动点击） |
| `board/BoardModel.js` | 回字形路径生成 |
| `board/TileTypes.js` | 基础格子类型 |
| `render/Renderer.js` | 渲染调度 |
| `render/Camera.js` | 2D 坐标系 |
| `render/BoardRenderer.js` | 棋盘绘制 |
| `render/DiceRenderer.js` | 骰子绘制+翻滚动画 |
| `main.js` | 初始化 |

**验证标准**：点击骰子 → 看到骰子在回字形棋盘上翻滚 → 走完一圈回到起点

---

### Phase 2：战斗核心

| 文件 | 工作内容 |
|---|---|
| `battle/WeaponBase.js` | 武器基类（飞刀+弓箭） |
| `battle/WeaponFactory.js` | 创建武器 |
| `battle/Projectile.js` | 投掷物飞行 |
| `battle/Monster.js` | 怪物模型 |
| `battle/MonsterSpawner.js` | 波次生成 |
| `battle/DamageCalc.js` | 伤害公式（简化版） |
| `battle/CoreEntity.js` | 核心血量 |
| `render/MonsterRenderer.js` | 怪物绘制 |
| `render/ProjectileRenderer.js` | 投掷物动画 |
| `render/DmgNumberRenderer.js` | 飘字 |
| `ui/UIManager.js` | 基础面板管理 |
| `ui/ResourcePanel.js` | 波次/核心血量显示 |

**验证标准**：骰子经过武器格 → 飞出投掷物 → 命中怪物 → 数字飘出 → 怪物死亡 → 波次推进

---

### Phase 3：资源经济

| 文件 | 工作内容 |
|---|---|
| `gather/ResourceManager.js` | 资源管理 |
| `gather/GatherTile.js` | 采集格产出 |
| `board/BoardExpander.js` | 棋盘扩展 |
| `dice/DiceUpgrade.js` | 骰面升级+上限突破 |
| `upgrade/Shop.js` | 武器商店 |
| `battle/WeaponEvolution.js` | 武器进化（白→绿→蓝） |
| `ui/WeaponPanel.js` | 武器面板 |

**验证标准**：切换采集模式 → 采集资源 → 购买/升级武器 → 扩展棋盘 → 升级骰面

---

### Phase 4：声望 + 科技树

| 文件 | 工作内容 |
|---|---|
| `upgrade/PrestigeManager.js` | 声望重置系统 |
| `upgrade/TechTree.js` | 科技树状态 |
| `upgrade/TechNode.js` | 节点定义 |
| `battle/DamageCalc.js` | 更新：加入完整乘算公式 |
| `ui/TechTreePanel.js` | 科技树 UI |
| `ui/PrestigePanel.js` | 声望 UI |
| `core/SaveManager.js` | 存档系统 |
| `render/ParticleSystem.js` | 声望特效 |

**验证标准**：打到 50 波 → 声望重置 → 获得威望点 → 研发科技树 → 再次推进明显更快

---

### Phase 5：深化

| 文件 | 工作内容 |
|---|---|
| `skill/SkillManager.js` | 技能系统 |
| `skill/SkillDefs.js` | 技能定义 |
| `gather/Worker.js` | 工人/离线 |
| `dice/DiceRoller.js` | 更新：自动掷骰分级 |
| `battle/WeaponEvolution.js` | 更新：紫/橙品质+专精 |
| `lib/break_eternity.js` | 大数库接入 |
| `render/Camera.js` | 更新：可切换 2.5D |
| `ui/SkillBar.js` | 技能栏 UI |

**验证标准**：自动掷骰运行 → 技能手动释放 → 武器进化到紫色自动攻击 → 离线收益正确计算
