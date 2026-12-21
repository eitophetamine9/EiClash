<div align="center">

  <img src="docs/assets/healer.gif" alt="EiClash Animated Healer" width="112" />

  <h1>EiClash</h1>

  <p>
    Your all-in-one Clash of Clans companion — track upgrades and live timers, plan armies, check Clan Wars, build 3D bases with attack replays, and chat with VillagEirAI.
  </p>

  <p>
    <a href="https://eiclash-web.onrender.com">
      <img src="https://img.shields.io/badge/Live_App-eiclash--web.onrender.com-E8AA2C?style=for-the-badge&logo=render&logoColor=161311" alt="Live App" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B1120" alt="React 19" /></a>
    <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5" /></a>
    <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" /></a>
    <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" /></a>
    <a href="https://fastify.dev/"><img src="https://img.shields.io/badge/Fastify-5-000000?style=for-the-badge&logo=fastify&logoColor=white" alt="Fastify 5" /></a>
    <a href="https://neon.tech/"><img src="https://img.shields.io/badge/Neon_PostgreSQL-16-00E599?style=for-the-badge&logo=postgresql&logoColor=0B1120" alt="Neon PostgreSQL 16" /></a>
    <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20+" /></a>
    <a href="https://vitest.dev/"><img src="https://img.shields.io/badge/Vitest-5-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest 5" /></a>
    <a href="https://www.docker.com/"><img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker Compose" /></a>
  </p>

</div>

**Live App:** [https://eiclash-web.onrender.com](https://eiclash-web.onrender.com) · **Technical Guide:** [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md)

---

## What You Can Do in EiClash

- **Track Every Upgrade & Auto-Sync:** Paste your in-game village data (*Settings → More Settings → Export village data*) to see everything left for your Home Village (TH1–19 + Supercharges) and Builder Base (BH1–10). Heroes, troops, spells, pets, equipment, and trophies refresh automatically via Supercell's official API whenever you open EiClash or switch back to the tab. For buildings and timers, press **Ctrl+V anywhere**, tap **Paste Sync**, turn on **Auto-Complete Elapsed Timers** (with 1-click Undo), or link a private **iPhone Shortcut / Android MacroDroid** button to sync in the background with 1 tap.
- **Discounts & Helper Hut:** Turn on Gold Pass or Hammer Jam discounts to see updated costs and times right away. Set your **Builder's Apprentice** and **Lab Assistant** levels, assign them to running upgrades to shorten live countdowns automatically, and re-sync anytime potions shift your timers.
- **Custom Upgrade Planner:** Open the separate **Custom Planner** tab to pick exact buildings, heroes, Hero Equipment, pets, troops, spells, walls, or Supercharges with custom target levels and quantities — and see total Gold, Elixir, Dark Elixir, Ores, and estimated builder/lab finish dates with your Gold Pass and Helpers applied.
- **Rank Progress (Ranked Battles + Legacy) & Active Gear:** Follow your current **Ranked Battles** league ladder (Skeleton through Electro & Legend) alongside your preserved **Legacy Ranks**, Trophy and War Star history, and active Hero Equipment & Super Troops.
- **Upgrade Advisor, Magic Items & 6th Builder:** Choose **Strategic Rush**, **Balanced**, or **Full Max** to see what to upgrade next, find the best place to use Books, Hammers, Potions, and Runes, estimate Ore needs, and check your **6th Builder (B.O.B)** checklist.
- **Army Composer & Copy Links:** Build armies for any Town Hall with Troops, Super Troops, Spells, Siege Machines, Heroes, and Pets. Generate official Clash of Clans **Copy Army links & QR codes**, and log attacks to see your most-used armies, heroes, and pets.
- **Clan & War Tracker:** Look up your Clan (or any Clan Tag) to view its CWL League, war win streak, sortable member list, and live Clan War scoreboard with remaining attacks.
- **3D Base Builder, Sceneries, Sounds & Attack Replays:** Design bases on the go for any Town Hall or Builder Hall with smooth drag-and-drop, official Clash of Clans **Sceneries** right on the grid, real **in-game building & battle sounds**, defense range/heatmap overlays, **Community Base Gallery** cloning, **QR copy links**, and **3D attack replays** (Fireball, Super Bowler, Giant Arrow, Spiky Ball, E-Drag chains, and more).
- **VillagEirAI Helper:** Chat with the Home Village Villager anytime for Clash of Clans strategy, Hero Pet pairings, Ranked Battles tips, and live upgrade costs/times — with a **Short** mode and instant **"Make shorter"** follow-ups at zero cost.
- **Alerts, Themes, Lite Mode & Installable App:** Get notified when upgrades finish (Browser Push, Discord, or Email), share read-only progress links, switch between **Light / Dark** themes, official Sceneries, and **Performance / Lite Mode** (for smooth speed on older phones and laptops), and install EiClash right to your phone's home screen.

---

## Project Layout

```text
EiClashTracker/
├── docs/
│   ├── DOCUMENTATION.md                # Full technical documentation
│   ├── ARCHITECTURE.md / ASSUMPTIONS.md / DEPLOYMENT.md
│   └── assets/ (healer.gif, archer-cheer.gif)
├── packages/
│   ├── data/                           # Clash of Clans upgrade & combat data files
│   └── core/                           # Shared tracker, army, advisor & base builder logic
└── apps/
    ├── server/                         # Backend API, Neon database, Supercell sync & VillagEirAI
    └── web/                            # Frontend app, 3D Base Studio, sounds & PWA
```

For full technical details — including how syncing, database tables, security guards, sound effects, 3D rendering, local setup, and deployment work — see **[docs/DOCUMENTATION.md](docs/DOCUMENTATION.md)**.

---

## License

The EiClash source code is licensed under the **[MIT License](LICENSE)** — feel free to use or modify it while keeping the copyright notice and license file. Clash of Clans names, art, sceneries, and sound effects remain the property of Supercell.

> **Fan Content Disclaimer:** This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: [www.supercell.com/fan-content-policy](https://www.supercell.com/fan-content-policy).

<div align="center">
  <img src="docs/assets/archer-cheer.gif" alt="EiClash Animated GIF" width="200" />
</div>
