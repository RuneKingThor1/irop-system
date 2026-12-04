/**
 * The armor lines (Johnald, 2026-12-04). Run once as the GM, as a script macro, after reloading (F5);
 * safe to run again. It makes a General tree, "Armor", its own tab on every Dossier, open to anyone and
 * not gated: one tier per line, Rank I at 20 XP, Rank II at 30 needing Rank I.
 *   Light   I worn light armor passes for clothing at a checkpoint; II +1 dodge a round, +1 off a dodged hit
 *   Medium  I +50% Armor HP; II carry cost halved while worn, +1 mod slot
 *   Heavy   I +50% Armor HP; II carry cost halved while worn, +1 DR against every type
 *   Shield  I +1 DR, +3 Defense, +2 Armor HP; II ignores 1 Shred, +2 Defense, +3 Armor HP
 * Medium and Heavy Armor Mastery, once the Legionary's and the Warmachine's, are the same perks: the
 * sidebar items are moved to the Generalist and rewritten. Shield Specialist I and II, once the
 * Vanguard's, are renamed Shield Mastery I and II. Light Armor Mastery is new. Characters' own copies
 * are left as they are; their numbers still work by name.
 * It lists what it will do and asks first.
 */
(async () => {
  if ( !game.user.isGM ) return ui.notifications.warn("Run this as the GM.");
  const IMG = "icons/svg/upgrade.svg";
  const p = (...lines) => lines.map(l => `<p>${l}</p>`).join("");
  const LINES = [
    { name: "Light Armor Mastery",
      r1: "Worn light armor passes for clothing: at a checkpoint it, and the mods fitted to it, do not count toward what shows.",
      r2: "While you wear light armor you have +1 dodge per round, and a successful dodge takes 1 more off the hit." },
    { name: "Medium Armor Mastery",
      r1: "Worn medium armor gains 50% more Armor HP, worked off its base value, rounded up.",
      r2: "Worn medium armor counts half its weight toward your carry, and gains +1 mod slot." },
    { name: "Heavy Armor Mastery",
      r1: "Worn heavy armor gains 50% more Armor HP, worked off its base value, rounded up.",
      r2: "Worn heavy armor counts half its weight toward your carry, and gains +1 DR against every damage type." },
    { name: "Shield Mastery", old: "Shield Specialist",
      r1: "Your shield gains +1 DR against every damage type, +3 Defense and +2 Armor HP.",
      r2: "Your shield ignores 1 Shred (to a minimum of 0), and gains +2 Defense and +3 Armor HP." }
  ];
  const TREE = "Armor";
  const ROMAN = ["I", "II"];
  const fold = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const findPerk = name => game.items.find(i => (i.type === "ability") && (fold(i.name) === fold(name)));
  const perkName = (line, rank) => `${line.name} ${ROMAN[rank - 1]}`;
  const existing = (line, rank) => findPerk(perkName(line, rank)) ?? (line.old ? findPerk(`${line.old} ${ROMAN[rank - 1]}`) : null);
  const tree = game.items.find(i => (i.type === "skillTree") && (i.system.kind === "general") && (fold(i.name) === fold(TREE)));

  const plan = LINES.flatMap(l => [1, 2].map(r => {
    const item = existing(l, r);
    const name = perkName(l, r);
    if ( !item ) return `${name}: new`;
    return (item.name === name) ? `${name}: moved to the Generalist, rewritten` : `${item.name}: renamed ${name}, moved to the Generalist`;
  }));
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Armor lines" },
    content: `<p>Make the Armor tab of the General tree, four lines of two ranks?</p><ul>${plan.map(x => `<li>${x}</li>`).join("")}</ul>
      <p>The tree is ${tree ? "already there: it is rebuilt, keeping anything else you put in." : "new."}</p>`
  });
  if ( !ok ) return null;

  const folder = game.items.find(i => (i.type === "ability") && (i.system.source === "generalist") && i.folder)?.folder ?? null;
  const made = {};
  for ( const [n, line] of LINES.entries() ) {
    for ( const rank of [1, 2] ) {
      const name = perkName(line, rank);
      const pre = (rank === 1) ? "None" : perkName(line, 1);
      const system = { kind: "passive", source: "generalist", tree: TREE, rank, tier: n + 1, energyCost: 0,
        actionType: "passive", description: p(`<strong>Pre-Requisites:</strong> ${pre}`, line[`r${rank}`]) };
      let item = existing(line, rank);
      if ( item ) await item.update({ name, system, folder: folder?.id ?? item.folder?.id ?? null });
      else item = await Item.implementation.create({ name, type: "ability", img: IMG, folder: folder?.id ?? null, system });
      made[name] = item;
    }
  }

  // The tree: one tier per line. Our nodes keep their ids on a rerun; anything else in a tier stays.
  const old = tree ? tree.system.toObject().tiers : [];
  const ours = new Set(Object.values(made).map(i => i.uuid));
  const tiers = LINES.map((line, n) => {
    const was = old[n]?.nodes ?? [];
    const node = (rank, xp, requires) => {
      const item = made[perkName(line, rank)];
      const prior = was.find(x => x.uuid === item.uuid);
      return { id: prior?.id ?? foundry.utils.randomID(), uuid: item.uuid, name: item.name, img: item.img, xp, requires };
    };
    const r1 = node(1, 20, "");
    const r2 = node(2, 30, r1.id);
    const extra = was.filter(x => !ours.has(x.uuid));
    for ( const x of extra ) if ( x.requires && !was.some(y => y.id === x.requires) ) x.requires = "";
    return { exclusive: false, nodes: [r1, r2, ...extra] };
  });
  const system = { role: "", kind: "general", tab: TREE, order: 2, gated: false, tiers,
    description: p("The armor lines, open to anyone. Each line is two ranks for one class of armor.") };
  if ( tree ) await tree.update({ system });
  else await Item.implementation.create({ name: TREE, type: "skillTree", img: "icons/svg/shield.svg", system });
  ui.notifications.info("Armor lines ready: eight perks on the Armor tab.");
})();
