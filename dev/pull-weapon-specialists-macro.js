/**
 * Role tree redo, step one (Johnald, 2026-12-02). Run once as the GM, as a script macro; safe to run
 * again. It takes the weapon and armor specialist perks out of the six Primary trees:
 *   - every "... Specialist I/II", "... Specialization I/II" and "... Armor Mastery I/II" node;
 *   - Tiers 4 and 8 are left with what remains (hollow for now, ruled); a tier left with one perk
 *     stops being Pick one.
 * The ability items stay in the world, and characters who bought them keep them. It lists what it
 * will remove and asks before changing anything.
 */
(async () => {
  if ( !game.user.isGM ) return ui.notifications.warn("Run this as the GM.");
  const PULL = /\b(Specialist|Specialization|Armor Mastery) (I|II)$/;
  const trees = game.items.filter(i => (i.type === "skillTree") && (i.system.kind === "primary"));
  const plan = [];
  for ( const tree of trees ) {
    const tiers = tree.system.toObject().tiers;
    const gone = [];
    const kept = tiers.map((t, n) => {
      const nodes = t.nodes.filter(x => {
        if ( !PULL.test(String(x.name ?? "").trim()) ) return true;
        gone.push(`T${n + 1} ${x.name}`);
        return false;
      });
      return { ...t, nodes, exclusive: t.exclusive && (nodes.length > 1) };
    });
    if ( !gone.length ) continue;
    // A node left needing one taken out loses the requirement.
    const ids = new Set(kept.flatMap(t => t.nodes.map(x => x.id)));
    for ( const t of kept ) for ( const x of t.nodes ) if ( x.requires && !ids.has(x.requires) ) x.requires = "";
    plan.push({ tree, tiers: kept, gone });
  }
  if ( !plan.length ) return ui.notifications.info("No weapon or armor specialist perks are left in the Primary trees.");
  const list = plan.map(p => `<p><b>${p.tree.name}</b>: ${p.gone.join(", ")}</p>`).join("");
  const count = plan.reduce((n, p) => n + p.gone.length, 0);
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Pull weapon and armor specialists" },
    content: `<p>Take these ${count} perks out of the Primary trees? The abilities stay in the world.</p>${list}`
  });
  if ( !ok ) return null;
  for ( const p of plan ) await p.tree.update({ "system.tiers": p.tiers });
  ui.notifications.info(`Took ${count} specialist perks out of ${plan.length} Primary trees.`);
})();
