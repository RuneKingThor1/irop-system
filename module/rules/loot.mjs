/**
 * The loot pile (Johnald, 2026-11-30): after a fight the GM sets out what was found, the way
 * an RPG's loot window does, and hands it to the squad. Ruled:
 *   - the GM fills it by dragging items in, by pulling the gear off the fight's defeated foes,
 *     and by typing in Credits, Valuables and Alien Alloys
 *   - players ask for items; the GM hands each one out
 *   - currency is split evenly across the squad; what does not divide stays in the pile
 *   - only the deployed squad's players see it
 * Pure data, kept apart from Foundry so it can be tested. The pile lives in the world setting
 * "loot" (settings.mjs), which only a GM writes.
 */

/** What can be looted: physical things, never abilities, roles or the like. */
export const LOOT_TYPES = ["weapon", "armor", "gear", "mod"];

/** The three currencies, as an operative's system.wealth names them. */
export const LOOT_CURRENCIES = { credits: "Credits", valuables: "Valuables", alloys: "Alien Alloys" };

/** An empty pile. */
export function emptyLoot() {
  return { open: false, title: "", items: [], currency: { credits: 0, valuables: 0, alloys: 0 }, pulled: [] };
}

/** A pile as stored, with anything missing filled in, so old or partial data reads safely. */
export function normalLoot(raw) {
  const base = emptyLoot();
  const l = (raw && (typeof raw === "object")) ? raw : {};
  return {
    open: !!l.open,
    title: String(l.title ?? ""),
    items: Array.isArray(l.items) ? l.items.filter(e => e?.id && e?.data).map(e => ({ ...e, requests: Array.isArray(e.requests) ? e.requests : [] })) : [],
    currency: Object.fromEntries(Object.keys(base.currency).map(k => [k, Math.max(0, Math.floor(Number(l.currency?.[k]) || 0))])),
    pulled: Array.isArray(l.pulled) ? l.pulled : []
  };
}

/**
 * Whether an item may go in the pile when pulled off a defeated foe: physical, and not a natural
 * weapon (claws and teeth stay with the body).
 */
export function lootable(item) {
  if ( !LOOT_TYPES.includes(item?.type) ) return false;
  if ( (item.type === "weapon") && (item.system?.weaponClass === "natural") ) return false;
  return true;
}

/**
 * An item's data made ready for the pile: no id or folder, not worn, not stowed, not fitted to or
 * loaded in anything it came off.
 * @param {object} data   the item's toObject()
 */
export function lootData(data) {
  const copy = structuredClone(data ?? {});
  for ( const key of ["_id", "folder", "sort", "ownership", "_stats"] ) delete copy[key];
  const s = copy.system ?? (copy.system = {});
  if ( "equipped" in s ) s.equipped = false;
  if ( "stowed" in s ) s.stowed = false;
  if ( "installedOn" in s ) s.installedOn = "";
  if ( "loadedHost" in s ) s.loadedHost = "";
  return copy;
}

/** A pile entry for an item. */
export function lootEntry(data, id, from = "") {
  return { id, data: lootData(data), from, requests: [] };
}

/** Ask for an entry, or take the ask back. Returns the new request list. */
export function toggleRequest(requests = [], actorId) {
  return requests.includes(actorId) ? requests.filter(r => r !== actorId) : [...requests, actorId];
}

/**
 * An even split of a currency across a number of operatives.
 * @returns {{each: number, left: number}}  what each gets, and what stays in the pile
 */
export function splitCurrency(total, ways) {
  const t = Math.max(0, Math.floor(Number(total) || 0));
  const n = Math.max(0, Math.floor(Number(ways) || 0));
  if ( !n ) return { each: 0, left: t };
  return { each: Math.floor(t / n), left: t % n };
}
