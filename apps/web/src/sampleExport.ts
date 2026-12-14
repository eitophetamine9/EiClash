/**
 * Generates a realistic sample Town Hall 12 village export (in-game JSON format)
 * so users can explore EiClashTracker without needing to paste their own export first.
 * Includes active timers: one already elapsed ("probably finished"), one short countdown,
 * one multi-hour defense, one hero upgrade, and one lab spell upgrade.
 */
export function buildSampleExportJson(nowMs = Date.now()): string {
  // Set export timestamp 10 minutes ago so a 300s timer enters "probably finished" immediately.
  const exportTimestampSec = Math.floor((nowMs - 10 * 60 * 1000) / 1000);

  const sample = {
    tag: '#2PP8YQ9V',
    timestamp: exportTimestampSec,
    buildings: [
      { data: 1000001, lvl: 12 }, // Town Hall
      { data: 1000015, lvl: 1, cnt: 5 }, // 5 Builder's Huts
      { data: 1000000, lvl: 10, cnt: 4 }, // Army Camps
      { data: 1000002, lvl: 14, cnt: 7 }, // Elixir Collectors
      { data: 1000004, lvl: 14, cnt: 7 }, // Gold Mines
      { data: 1000003, lvl: 13, cnt: 4 }, // Elixir Storages
      { data: 1000005, lvl: 13, cnt: 4 }, // Gold Storages
      { data: 1000023, lvl: 7, cnt: 3 }, // Dark Elixir Drills
      { data: 1000024, lvl: 7, cnt: 1 }, // Dark Elixir Storage
      { data: 1000006, lvl: 14, cnt: 1 }, // Barracks
      { data: 1000026, lvl: 9, cnt: 1 }, // Dark Barracks
      { data: 1000007, lvl: 10, cnt: 1 }, // Laboratory
      { data: 1000020, lvl: 6, cnt: 1 }, // Spell Factory
      { data: 1000029, lvl: 5, cnt: 1 }, // Dark Spell Factory
      { data: 1000014, lvl: 8, cnt: 1 }, // Clan Castle
      { data: 1000059, lvl: 2, cnt: 1 }, // Workshop
      { data: 1000070, lvl: 5, cnt: 1 }, // Blacksmith
      { data: 1000071, lvl: 6, cnt: 1 }, // Hero Hall

      // Defenses (some mid-upgrade)
      { data: 1000008, lvl: 15, cnt: 6 }, // Cannons
      { data: 1000008, lvl: 15, timer: 300 }, // Cannon timer expired 5m ago -> Probably finished
      { data: 1000009, lvl: 15, cnt: 7 }, // Archer Towers
      { data: 1000009, lvl: 15, timer: 645 }, // Archer Tower finishes ~45s from now
      { data: 1000011, lvl: 10, cnt: 5 }, // Wizard Towers
      { data: 1000012, lvl: 9, cnt: 3 }, // Air Defenses
      { data: 1000012, lvl: 9, timer: 18_420 }, // Air Defense upgrading (~5h)
      { data: 1000013, lvl: 10, cnt: 4 }, // Mortars
      { data: 1000019, lvl: 9, cnt: 5 }, // Hidden Teslas
      { data: 1000021, lvl: 5, cnt: 4 }, // X-Bows
      { data: 1000027, lvl: 5, cnt: 3 }, // Inferno Towers
      { data: 1000028, lvl: 6, cnt: 2 }, // Air Sweepers
      { data: 1000031, lvl: 2, cnt: 1 }, // Eagle Artillery
      { data: 1000032, lvl: 6, cnt: 2 }, // Bomb Towers

      // Walls (300 total at TH12)
      { data: 1000010, lvl: 13, cnt: 110 },
      { data: 1000010, lvl: 12, cnt: 190 },
    ],
    traps: [
      { data: 12000000, lvl: 7, cnt: 6 }, // Bombs
      { data: 12000001, lvl: 5, cnt: 6 }, // Spring Traps
      { data: 12000002, lvl: 5, cnt: 5 }, // Giant Bombs
      { data: 12000005, lvl: 5, cnt: 5 }, // Air Bombs
      { data: 12000006, lvl: 3, cnt: 6 }, // Seeking Air Mines
      { data: 12000008, lvl: 4, cnt: 3 }, // Skeleton Traps
      { data: 12000016, lvl: 2, cnt: 1 }, // Tornado Trap
    ],
    heroes: [
      { data: 28000000, lvl: 56 }, // Barbarian King
      { data: 28000001, lvl: 59, timer: 98_200 }, // Archer Queen (~1d 3h)
      { data: 28000002, lvl: 34 }, // Grand Warden
      { data: 28000006, lvl: 32 }, // Minion Prince
    ],
    units: [
      { data: 4000000, lvl: 8 }, // Barbarian
      { data: 4000001, lvl: 8 }, // Archer
      { data: 4000003, lvl: 8 }, // Giant
      { data: 4000004, lvl: 7 }, // Wall Breaker
      { data: 4000005, lvl: 8 }, // Balloon
      { data: 4000006, lvl: 8 }, // Wizard
      { data: 4000007, lvl: 5 }, // Healer
      { data: 4000008, lvl: 7 }, // Dragon
      { data: 4000009, lvl: 7 }, // P.E.K.K.A
      { data: 4000010, lvl: 7 }, // Minion
      { data: 4000011, lvl: 8 }, // Hog Rider
      { data: 4000012, lvl: 6 }, // Valkyrie
      { data: 4000013, lvl: 8 }, // Golem
      { data: 4000015, lvl: 4 }, // Witch
      { data: 4000017, lvl: 5 }, // Lava Hound
      { data: 4000022, lvl: 4 }, // Bowler
      { data: 4000023, lvl: 5 }, // Baby Dragon
      { data: 4000024, lvl: 6 }, // Miner
      { data: 4000053, lvl: 3 }, // Yeti
      { data: 4000058, lvl: 4 }, // Ice Golem
      { data: 4000059, lvl: 3 }, // Electro Dragon
    ],
    siege_machines: [
      { data: 4000051, lvl: 2 }, // Wall Wrecker
      { data: 4000052, lvl: 3 }, // Battle Blimp
      { data: 4000062, lvl: 2 }, // Stone Slammer
    ],
    spells: [
      { data: 26000000, lvl: 8 }, // Lightning Spell
      { data: 26000001, lvl: 7 }, // Healing Spell
      { data: 26000002, lvl: 5, timer: 46_800 }, // Rage Spell (~13h)
      { data: 26000003, lvl: 3 }, // Jump Spell
      { data: 26000005, lvl: 6 }, // Freeze Spell
      { data: 26000009, lvl: 5 }, // Poison Spell
      { data: 26000010, lvl: 4 }, // Earthquake Spell
      { data: 26000011, lvl: 4 }, // Haste Spell
      { data: 26000017, lvl: 5 }, // Skeleton Spell
      { data: 26000028, lvl: 4 }, // Bat Spell
    ],
    equipment: [
      { data: 90000000, lvl: 14 }, // Barbarian Puppet
      { data: 90000001, lvl: 15 }, // Rage Vial
      { data: 90000002, lvl: 14 }, // Archer Puppet
      { data: 90000003, lvl: 15 }, // Invisibility Vial
      { data: 90000004, lvl: 15 }, // Eternal Tome
      { data: 90000010, lvl: 18 }, // Giant Gauntlet
    ],
  };

  return JSON.stringify(sample, null, 2);
}
