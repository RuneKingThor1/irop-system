/**
 * Mutant attributes (Johnald, 2026-11-30). Run once as the GM, as a script macro; safe to run again.
 * It finds every species that carries mutations (the Mutant) and:
 *   - sets its attributes to STR 40, AGI 40, TGH 40, CHA 40, LCK 20, INT 40, PER 40;
 *   - ticks Attribute shifts, so enlistment adds a Shifts step: +10 to one attribute and -5 to
 *     three others, never Luck.
 *
 * Mutant characters already made are left alone. Their scores were set under the old block, so
 * the GM moves them to the new rule by hand if wanted.
 */
(async () => {
  if ( !game.user.isGM ) return ui.notifications.warn("Run this as the GM.");
  const attributes = { str: 40, agi: 40, tgh: 40, cha: 40, lck: 20, int: 40, per: 40 };
  const species = game.items.filter(i => (i.type === "species") && i.system.mutations);
  if ( !species.length ) return ui.notifications.warn("No species carries mutations in this world. Tick Carries mutations on the Mutant species first.");
  for ( const s of species ) await s.update({ "system.attributes": attributes, "system.shifts": true });
  ui.notifications.info(`Updated ${species.map(s => s.name).join(", ")}: 40 in all, Luck 20, with attribute shifts.`);
})();
