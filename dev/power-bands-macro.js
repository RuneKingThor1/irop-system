/**
 * Power range bands (Johnald, 2026-12-04, "option 2"). Run once as the GM, as a script macro, after
 * reloading (F5) on the system that has power bands; safe to run again. A power's optimal range is a
 * band now (Self, Short, Medium, Long), as weapons have, not a tile count. This sets each power's own
 * band, as drafted below, on the powers in the Items sidebar and the copies characters hold:
 *
 *   - 0 tiles: Self.
 *   - Any rank, option or evolution that adds range: Short, so its ranks climb (each one moves the
 *     band one further, up to Long).
 *   - Otherwise, 8 tiles or more: Medium. Less: Short.
 *
 * Each piece's range becomes 1 (only above 0 counts now), and a piece whose whole text is "Range +2."
 * reads "Range one band further." It lists every power and its band, and asks before changing
 * anything. A power that already has a band set is shown and left alone.
 */
(async () => {
  if ( !game.user.isGM ) return ui.notifications.warn("Run this as the GM.");
  if ( !CONFIG.Item.dataModels?.ability?.schema?.fields?.paraphysics?.fields?.band ) {
    return ui.notifications.error("This world is not running the system with power bands yet. Reload (F5), then run this again.", { permanent: true });
  }
  const LABEL = { self: "Self", short: "Short", medium: "Medium", long: "Long" };
  const ORDER = ["self", "short", "medium", "long"];
  const isPower = i => (i.type === "ability") && !!i.system.paraphysics?.discipline;
  const RANGE_TEXT = /^\s*(<p>)?\s*Range \+\d+\.?\s*(<\/p>)?\s*$/i;
  const tidy = piece => {
    if ( !piece || !((Number(piece.range) || 0) > 0) ) return piece;
    const out = { ...piece, range: 1 };
    if ( RANGE_TEXT.test(String(piece.text ?? "")) ) out.text = "Range one band further.";
    return out;
  };
  const plan = item => {
    const s = item.system.toObject ? item.system.toObject() : foundry.utils.deepClone(item.system);
    const p = s.paraphysics;
    const pieces = [p.rank2, p.rank4, ...(p.options ?? []), ...(p.evolutions ?? [])];
    const steps = pieces.filter(x => (Number(x?.range) || 0) > 0).length;
    const tiles = Number(s.range) || 0;
    const set = p.band || "";
    const band = set || ((tiles <= 0) ? "self" : (steps ? "short" : ((tiles >= 8) ? "medium" : "short")));
    const top = ORDER[Math.min(3, ORDER.indexOf(band) + steps)];
    const update = { _id: item.id, "system.paraphysics.band": band };
    if ( p.rank2 ) update["system.paraphysics.rank2"] = tidy(p.rank2);
    if ( p.rank4 ) update["system.paraphysics.rank4"] = tidy(p.rank4);
    update["system.paraphysics.options"] = (p.options ?? []).map(tidy);
    update["system.paraphysics.evolutions"] = (p.evolutions ?? []).map(tidy);
    return { item, tiles, band, top, steps, kept: !!set, update };
  };

  const world = game.items.filter(isPower).map(plan);
  const owned = [];
  for ( const actor of game.actors ) {
    const list = actor.items.filter(isPower).map(plan);
    if ( list.length ) owned.push({ actor, list });
  }
  if ( !world.length && !owned.length ) return ui.notifications.info("No powers found.");

  const seen = new Map();
  for ( const r of [...world, ...owned.flatMap(o => o.list)] ) if ( !seen.has(r.item.name) ) seen.set(r.item.name, r);
  const rows = [...seen.values()].sort((a, b) => ORDER.indexOf(a.band) - ORDER.indexOf(b.band) || a.item.name.localeCompare(b.item.name))
    .map(r => `<tr><td>${foundry.utils.escapeHTML(r.item.name)}</td><td>${r.tiles || "-"}</td><td><b>${LABEL[r.band]}</b>${r.kept ? " (set already)" : ""}</td><td>${r.steps ? `${LABEL[r.top]} at most` : ""}</td></tr>`).join("");
  const count = world.length + owned.reduce((n, o) => n + o.list.length, 0);
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Power range bands" },
    position: { width: 560 },
    content: `<p>Set the optimal range band on ${count} power${count === 1 ? "" : "s"} (${world.length} in the sidebar, the rest on characters)?</p>
      <table><thead><tr><th>Power</th><th>Old tiles</th><th>Band</th><th>With its ranks</th></tr></thead><tbody>${rows}</tbody></table>`
  });
  if ( !ok ) return null;
  if ( world.length ) await Item.implementation.updateDocuments(world.map(r => r.update));
  for ( const { actor, list } of owned ) await actor.updateEmbeddedDocuments("Item", list.map(r => r.update));
  ui.notifications.info(`Set range bands on ${count} power${count === 1 ? "" : "s"}.`);
})();
