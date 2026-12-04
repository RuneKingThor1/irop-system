/**
 * Range leaves the upgrades (Johnald, 2026-12-04). Run once as the GM, as a script macro, after
 * reloading (F5); safe to run again. For every power that had Range as its Main or Side Upgrade, in the
 * Items sidebar and on characters:
 *   - that upgrade slot is cleared, for you to refill;
 *   - the range its Rank 2 and Rank 4 added is removed, and a rank text that only said so
 *     ("Range one band further." or "Range +2.") is cleared;
 *   - its band is reset from its old tiles, since its ranks no longer move it: 0 Self, 8 or more
 *     Medium, less Short. Range from a Rank 3 option or an evolution is left as it is.
 * It lists what it will change and asks first.
 */
(async () => {
  if ( !game.user.isGM ) return ui.notifications.warn("Run this as the GM.");
  const LABEL = { self: "Self", short: "Short", medium: "Medium", long: "Long" };
  const ONLY_RANGE = /^\s*(<p>)?\s*Range (one band further|\+\d+)\.?\s*(<\/p>)?\s*$/i;
  const isPower = i => (i.type === "ability") && !!i.system.paraphysics?.discipline;
  const plan = item => {
    const src = item._source.system;
    const p = src.paraphysics ?? {};
    const had = (p.trackA === "range") || (p.trackB === "range");
    const ranks = ["rank2", "rank4"].filter(k => (Number(p[k]?.range) || 0) > 0);
    if ( !had && !ranks.length ) return null;
    const tiles = Number(src.range) || 0;
    const band = (tiles <= 0) ? "self" : ((tiles >= 8) ? "medium" : "short");
    const update = { _id: item.id, "system.paraphysics.band": band };
    if ( p.trackA === "range" ) update["system.paraphysics.trackA"] = "";
    if ( p.trackB === "range" ) update["system.paraphysics.trackB"] = "";
    for ( const k of ranks ) {
      update[`system.paraphysics.${k}.range`] = 0;
      if ( ONLY_RANGE.test(String(p[k]?.text ?? "")) ) update[`system.paraphysics.${k}.text`] = "";
    }
    return { item, band, update };
  };
  const world = game.items.filter(isPower).map(plan).filter(Boolean);
  const owned = [];
  for ( const actor of game.actors ) {
    const list = actor.items.filter(isPower).map(plan).filter(Boolean);
    if ( list.length ) owned.push({ actor, list });
  }
  const count = world.length + owned.reduce((n, o) => n + o.list.length, 0);
  if ( !count ) return ui.notifications.info("No power has Range as an upgrade any more.");
  const seen = new Map();
  for ( const r of [...world, ...owned.flatMap(o => o.list)] ) if ( !seen.has(r.item.name) ) seen.set(r.item.name, r);
  const rows = [...seen.values()].sort((a, b) => a.item.name.localeCompare(b.item.name))
    .map(r => `<tr><td>${foundry.utils.escapeHTML(r.item.name)}</td><td>${LABEL[r.band]}</td></tr>`).join("");
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Clear the Range upgrade" },
    content: `<p>Clear Range from ${count} power${count === 1 ? "" : "s"} (${world.length} in the sidebar, the rest on characters)? Their upgrade slot is left blank for you to refill. Each keeps this band:</p>
      <table><thead><tr><th>Power</th><th>Band</th></tr></thead><tbody>${rows}</tbody></table>`
  });
  if ( !ok ) return null;
  if ( world.length ) await Item.implementation.updateDocuments(world.map(r => r.update));
  for ( const { actor, list } of owned ) await actor.updateEmbeddedDocuments("Item", list.map(r => r.update));
  ui.notifications.info(`Cleared the Range upgrade from ${count} power${count === 1 ? "" : "s"}.`);
})();
