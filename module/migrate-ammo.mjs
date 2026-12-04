import { weaponTypeOf } from "./rules/weapon-types.mjs";

/**
 * Close Quarters (Johnald, 2026-12-02): shotguns and SMGs move into the new class. Shotguns and
 * typed SMGs read as it on load (data/item.mjs); this saves the SMGs nobody typed, found by name.
 */
export async function migrateCloseQuarters() {
  if ( !game.users.activeGM?.isSelf ) return 0;
  // Shotguns and typed SMGs already read as Close Quarters on load; an untyped SMG is known only by name.
  const needs = i => (i.type === "weapon") && (i.system.weaponClass === "rifles") && (weaponTypeOf(i) === "smg");
  const change = i => ({ _id: i.id, "system.weaponClass": "closeQuarters" });
  let count = 0;
  const world = [];
  for ( const i of game.items ) if ( needs(i) ) world.push(change(i));
  if ( world.length ) { await Item.implementation.updateDocuments(world); count += world.length; }
  for ( const actor of game.actors ) {
    const list = [];
    for ( const i of actor.items ) if ( needs(i) ) list.push(change(i));
    if ( list.length ) { await actor.updateEmbeddedDocuments("Item", list); count += list.length; }
  }
  if ( count ) console.log(`irop | Moved ${count} weapon${count === 1 ? "" : "s"} into Close Quarters`);
  return count;
}

/**
 * Special ammo's Bypass DR folds into Penetration (Johnald, 2026-12-02). The guide has DR "countered
 * by Penetration", so the two fields did the same job. Any ammo with Bypass DR set has it added to
 * its Penetration and the Bypass DR cleared, on the GM's client at ready. Safe to run every load:
 * once cleared, nothing is left to move.
 */
export async function migrateAmmoBypass() {
  if ( !game.users.activeGM?.isSelf ) return 0;
  const needs = i => (i.type === "gear") && ((Number(i.system?._source?.ammo?.drBypass ?? i.system?.ammo?.drBypass) || 0) > 0);
  const change = i => {
    const a = i.system._source?.ammo ?? i.system.ammo;
    return { _id: i.id, "system.ammo.penetration": (Number(a.penetration) || 0) + (Number(a.drBypass) || 0), "system.ammo.drBypass": 0 };
  };
  let count = 0;
  const world = [];
  for ( const i of game.items ) if ( needs(i) ) world.push(change(i));
  if ( world.length ) { await Item.implementation.updateDocuments(world); count += world.length; }
  for ( const actor of game.actors ) {
    const list = [];
    for ( const i of actor.items ) if ( needs(i) ) list.push(change(i));
    if ( list.length ) { await actor.updateEmbeddedDocuments("Item", list); count += list.length; }
  }
  if ( count ) console.log(`irop | Folded Bypass DR into Penetration on ${count} ammo item${count === 1 ? "" : "s"}`);
  return count;
}
