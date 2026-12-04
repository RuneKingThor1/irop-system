/**
 * The weapon lines (Johnald, 2026-12-04), replacing the role weapon specialists. Run once as the GM,
 * as a script macro, after reloading (F5); safe to run again. It makes:
 *   - fourteen Generalist perks, Rank 1 and Rank 2 of seven lines: Small Arms, Rifles, Saturation,
 *     Precision, Close Quarters, One Handed, Two Handed (Natural, Chemthrowers and Launchers have none);
 *   - a General tree, "Weapons", its own tab on every Dossier, open to anyone and not gated: one tier
 *     per line, Rank 1 at 20 XP, Rank 2 at 30 needing Rank 1. Rank 3 (40 XP) is not designed yet;
 *     put it in by hand when it is, and running this again keeps it.
 * Names are in Roman numerals, "Small Arms Mastery I" (2026-12-04); a perk made under the first
 * names ("Small Arms Mastery (1)") is renamed, in the sidebar and on characters.
 * A perk already in the Items sidebar by that name is rewritten, not made twice. The numbers are in
 * the system (module/rules/perk-rules.mjs, WEAPON_LINES); the text here is what the card says.
 * It lists what it will do and asks first.
 */
(async () => {
  if ( !game.user.isGM ) return ui.notifications.warn("Run this as the GM.");
  const IMG = "icons/svg/upgrade.svg";
  const p = (...lines) => lines.map(l => `<p>${l}</p>`).join("");
  const LINES = [
    { name: "Small Arms",
      r1: "While a Small Arm is in your hand, your Dodge D.M. is -5.",
      r2: "Your Small Arms are -5 to hit at Short and Medium range." },
    { name: "Rifles",
      r1: "Your Rifles deal +1 critical damage.",
      r2: "Your Rifles are -5 to hit at Short and Medium range." },
    { name: "Saturation",
      r1: "Your Saturation weapons deal +1 damage at Medium range.",
      r2: "Your Saturation weapons are -5 to hit at Medium range." },
    { name: "Precision",
      r1: "Your Precision weapons gain +1 Penetration.",
      r2: "Your Precision weapons are -5 to hit at Medium and Long range." },
    { name: "Close Quarters",
      r1: "Your Close Quarters weapons deal +1 damage at Short range.",
      r2: "Your Close Quarters weapons are -5 to hit at Short range." },
    { name: "One Handed",
      r1: "Your melee attacks with One Handed weapons are -5 on the critical roll.",
      r2: "Your melee attacks with One Handed weapons are -5 to hit." },
    { name: "Two Handed",
      r1: "Your melee attacks with Two Handed weapons deal +1 damage.",
      r2: "Your melee attacks with Two Handed weapons are -5 to hit." }
  ];
  const TREE = "Weapons";
  const fold = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const perkName = (line, rank) => `${line.name} Mastery ${["I", "II", "III"][rank - 1]}`;
  const oldName = (line, rank) => `${line.name} Mastery (${rank})`;
  const findPerk = name => game.items.find(i => (i.type === "ability") && (fold(i.name) === fold(name)));
  const tree = game.items.find(i => (i.type === "skillTree") && (i.system.kind === "general") && (fold(i.name) === fold(TREE)));

  const names = LINES.flatMap(l => [perkName(l, 1), perkName(l, 2)]);
  const rewrite = LINES.flatMap(l => [1, 2].filter(r => findPerk(perkName(l, r)) ?? findPerk(oldName(l, r))).map(r => perkName(l, r)));
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Weapon lines" },
    content: `<p>Make the Weapons tab of the General tree, seven lines of two ranks (${names.length} perks)?</p>
      <p>${rewrite.length ? `Already there, rewritten (and renamed to Roman numerals): ${rewrite.join(", ")}.` : "All fourteen perks are new."}</p>
      <p>The tree is ${tree ? "already there: it is rebuilt, keeping any Rank 3 you put in." : "new."}</p>`
  });
  if ( !ok ) return null;

  // The Generalist perks' folder, so the new ones sit beside Strong Back and the rest.
  const folder = game.items.find(i => (i.type === "ability") && (i.system.source === "generalist") && i.folder)?.folder ?? null;
  const made = {};
  for ( const [n, line] of LINES.entries() ) {
    for ( const rank of [1, 2] ) {
      const name = perkName(line, rank);
      const pre = (rank === 1) ? "None" : perkName(line, 1);
      const system = { kind: "passive", source: "generalist", tree: TREE, rank, tier: n + 1, energyCost: 0,
        actionType: "passive", description: p(`<strong>Pre-Requisites:</strong> ${pre}`, line[`r${rank}`]) };
      let item = findPerk(name) ?? findPerk(oldName(line, rank));
      if ( item ) await item.update({ name, system });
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
    // A Rank 3 that needed the old Rank 2 still does.
    for ( const x of extra ) if ( x.requires && (was.find(y => y.id === x.requires)?.uuid === r2.uuid) ) x.requires = r2.id;
    return { exclusive: false, nodes: [r1, r2, ...extra] };
  });
  const system = { role: "", kind: "general", tab: TREE, order: 1, gated: false, tiers,
    description: p("The weapon lines, open to anyone. Each line is three ranks for one class of weapon: the first plays to what the class is, the second is accuracy where the class fights, the third a new ability (to come).") };
  if ( tree ) await tree.update({ system });
  else await Item.implementation.create({ name: TREE, type: "skillTree", img: "icons/svg/sword.svg", system });
  // Copies on characters under the first names take the new ones.
  const renames = Object.fromEntries(LINES.flatMap(l => [1, 2].map(r => [fold(oldName(l, r)), perkName(l, r)])));
  for ( const actor of game.actors ) {
    const updates = actor.items.filter(i => (i.type === "ability") && renames[fold(i.name)])
      .map(i => ({ _id: i.id, name: renames[fold(i.name)] }));
    if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
  }
  ui.notifications.info(`Weapon lines ready: ${names.length} perks on the Weapons tab.`);
})();
