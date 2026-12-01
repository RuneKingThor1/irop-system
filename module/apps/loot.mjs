import { getSquad } from "../settings.mjs";
import { registerAction, asGM } from "../socket.mjs";
import { stackFor, isStackable } from "../rules/stacks.mjs";
import { LOOT_TYPES, LOOT_CURRENCIES, emptyLoot, normalLoot, lootable, lootEntry, toggleRequest, splitCurrency } from "../rules/loot.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * The loot window (Johnald, 2026-11-30; the rules in rules/loot.mjs). The GM sets out what the
 * fight left behind and opens it to the squad; each player asks for what they want, and the GM
 * hands it out with a click on a name. Currency splits evenly across the squad.
 */

/** The pile as it stands. */
export function getLoot() {
  try {
    return normalLoot(game.settings.get("irop", "loot"));
  }
  catch {
    return emptyLoot();
  }
}

/** Change the pile (GM only): the change gets a copy and returns the new pile. */
async function changeLoot(change) {
  if ( !game.user.isGM ) throw new Error("Only a GM can change the loot.");
  const next = normalLoot(await change(foundry.utils.deepClone(getLoot())));
  return game.settings.set("irop", "loot", next);
}

/** Give an item to an operative: onto a stack of the same thing, or as a new item. */
async function giveItem(actor, data) {
  const stack = isStackable(data) ? stackFor(actor.items, data) : null;
  if ( stack ) return stack.update({ "system.quantity": (Number(stack.system.quantity) || 0) + (Number(data.system?.quantity) || 1) });
  return actor.createEmbeddedDocuments("Item", [data]);
}

/** Whether this user plays an operative in the squad, so sees the loot. */
function inSquad(user = game.user) {
  return getSquad().some(a => a.testUserPermission(user, "OWNER") && !user.isGM);
}

/**
 * A player asking for an item, or taking the ask back: run on the GM's client. Only for an
 * operative they own that is in the squad, and only while the loot is open.
 */
async function requestItem({ entryId, actorId }, user) {
  const loot = getLoot();
  if ( !loot.open ) return { error: "The loot is closed." };
  const actor = getSquad().find(a => a.id === actorId);
  if ( !actor ) return { error: "Only an operative in the squad can ask for loot." };
  if ( !actor.testUserPermission(user, "OWNER") ) return { error: `You do not play ${actor.name}.` };
  if ( !loot.items.some(e => e.id === entryId) ) return { error: "That item has already been handed out." };
  await changeLoot(l => {
    const entry = l.items.find(e => e.id === entryId);
    if ( entry ) entry.requests = toggleRequest(entry.requests, actorId);
    return l;
  });
  return null;
}

/** What players may ask the GM's client to do with the loot. Called once, at init. */
export function registerLootActions() {
  registerAction("loot.request", requestItem);
}

export class LootApp extends HandlebarsApplicationMixin(ApplicationV2) {

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "irop-loot",
    classes: ["irop", "irop-loot"],
    window: { title: "Loot", icon: "fa-solid fa-sack-dollar", resizable: true },
    position: { width: 560, height: "auto" },
    actions: {
      request: LootApp.#onRequest,
      remove: LootApp.#onRemove,
      pullDefeated: LootApp.#onPullDefeated,
      split: LootApp.#onSplit,
      openToSquad: LootApp.#onOpenToSquad,
      closeLoot: LootApp.#onCloseLoot,
      clear: LootApp.#onClear
    }
  };

  /** @override */
  static PARTS = {
    body: { template: "systems/irop/templates/apps/loot.hbs" }
  };

  static #instance;

  /** Open the window, reusing it if already open. */
  static open() {
    this.#instance ??= new this();
    return this.#instance.render({ force: true });
  }

  /**
   * The pile changed: redraw it where it is open, open it for the squad's players when the GM
   * opens it to them, and put it away when the GM closes it.
   */
  static sync() {
    const loot = getLoot();
    if ( game.user.isGM ) {
      if ( this.#instance?.rendered ) this.#instance.render();
      return;
    }
    if ( loot.open && inSquad() ) return this.open();
    if ( this.#instance?.rendered ) this.#instance.close();
  }

  /** @override */
  async _prepareContext(options) {
    const loot = getLoot();
    const isGM = game.user.isGM;
    const squad = getSquad().sort((a, b) => a.name.localeCompare(b.name));
    const mine = squad.filter(a => !isGM && a.testUserPermission(game.user, "OWNER")).map(a => a.id);
    const items = loot.items.map(e => {
      const d = e.data;
      const qty = Number(d.system?.quantity) || 0;
      return {
        id: e.id, name: d.name, img: d.img || "icons/svg/item-bag.svg", from: e.from,
        // Its text on hover, as plain words.
        tip: String(d.system?.description ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 400),
        type: game.i18n.localize(CONFIG.Item.typeLabels?.[d.type] ?? d.type),
        qty: (qty > 1) ? qty : 0,
        // A chip per squad member: lit when they asked for it; the GM's click gives it to them,
        // a player's click on their own asks for it or takes the ask back.
        who: squad.map(a => ({
          id: a.id, name: a.name, img: a.img,
          wants: e.requests.includes(a.id),
          mine: mine.includes(a.id)
        })),
        asked: e.requests.length
      };
    });
    const ways = squad.length;
    const currency = Object.entries(LOOT_CURRENCIES).map(([key, label]) => {
      const total = loot.currency[key];
      const { each } = splitCurrency(total, ways);
      return { key, label, total, each };
    });
    return {
      isGM, open: loot.open, title: loot.title, items, currency,
      squadSize: ways, anyCurrency: currency.some(c => c.total > 0),
      canSplit: ways > 0 && currency.some(c => c.each > 0),
      // Searching works off the viewed scene, so it still works after the fight is ended (2026-11-30).
      hasCombat: !!(game.combat || canvas?.scene),
      empty: !items.length && !currency.some(c => c.total > 0)
    };
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if ( !game.user.isGM ) return;
    const body = this.element.querySelector(".loot-body");
    if ( !body ) return;
    body.addEventListener("dragover", event => {
      event.preventDefault();
      body.classList.add("drag-over");
    });
    body.addEventListener("dragleave", event => {
      if ( !body.contains(event.relatedTarget) ) body.classList.remove("drag-over");
    });
    body.addEventListener("drop", event => this.#onDrop(event, body));
    // Currency and the title save as they are typed in.
    for ( const input of body.querySelectorAll("input[data-currency]") ) {
      input.addEventListener("change", () => changeLoot(l => {
        l.currency[input.dataset.currency] = Math.max(0, Math.floor(Number(input.value) || 0));
        return l;
      }));
    }
    body.querySelector("input[name=title]")?.addEventListener("change", event => changeLoot(l => {
      l.title = String(event.target.value ?? "").trim();
      return l;
    }));
  }

  /** An item, or a folder of items, dropped in from the sidebar or a compendium. */
  async #onDrop(event, body) {
    event.preventDefault();
    body.classList.remove("drag-over");
    let data;
    try {
      data = JSON.parse(event.dataTransfer.getData("text/plain"));
    }
    catch {
      return;
    }
    if ( !["Item", "Folder"].includes(data?.type) || !data.uuid ) return;
    const doc = await foundry.utils.fromUuid(data.uuid);
    const docs = (data.type === "Folder") ? ((doc?.type === "Item") ? doc.contents : []) : (doc ? [doc] : []);
    const items = docs.filter(i => LOOT_TYPES.includes(i.type));
    if ( !items.length ) return ui.notifications.warn("Only weapons, armor, gear and mods go in the loot.");
    return changeLoot(l => {
      for ( const i of items ) l.items.push(lootEntry(i.toObject(), foundry.utils.randomID(), i.parent?.name ?? ""));
      return l;
    });
  }

  /**
   * The GM: everything carried by the defeated foes, once per foe. A foe counts as defeated when
   * the tracker marks it so, it wears the Dead status, or its HP is 0 or less. The search covers the
   * running fight's combatants and every token on the viewed scene, so it still works once the GM
   * has ended the encounter, which is when loot is usually handed out (fix, 2026-11-30).
   */
  static async #onPullDefeated() {
    if ( !game.user.isGM ) return;
    const loot = getLoot();
    const down = (actor, marked = false) => marked || actor.statuses?.has?.("dead")
      || ((Number(actor.system?.vitals?.hp?.value) || 0) <= 0);
    const found = new Map();
    const consider = (token, actor, name, marked) => {
      if ( !actor || (actor.type === "operative") ) return;
      const key = token?.uuid ?? actor.uuid;
      if ( found.has(key) || loot.pulled.includes(key) ) return;
      if ( down(actor, marked) ) found.set(key, { actor, name: name || actor.name });
    };
    if ( game.combat ) for ( const c of game.combat.combatants ) consider(c.token, c.actor, c.name, c.isDefeated);
    if ( canvas?.scene ) for ( const t of canvas.scene.tokens ) consider(t, t.actor, t.name, false);
    if ( !found.size ) return ui.notifications.info("No defeated foes left to search on this scene. A foe counts once it is marked defeated, wears the Dead status, or is at 0 HP.");
    let count = 0;
    await changeLoot(l => {
      for ( const [key, { actor, name }] of found ) {
        for ( const item of actor.items ) {
          if ( !lootable(item) ) continue;
          l.items.push(lootEntry(item.toObject(), foundry.utils.randomID(), name));
          count++;
        }
        l.pulled.push(key);
      }
      return l;
    });
    const foes = [...found.values()];
    ui.notifications.info(`Searched ${foes.length} defeated ${(foes.length === 1) ? "foe" : "foes"}: ${count} ${(count === 1) ? "item" : "items"} found.`);
  }

  /** A click on a name: the GM gives the item to them; a player asks for it, or takes the ask back. */
  static async #onRequest(event, target) {
    const entryId = target.closest("[data-entry-id]")?.dataset.entryId;
    const actorId = target.dataset.actorId;
    if ( !entryId || !actorId ) return;
    if ( game.user.isGM ) return LootApp.#give(entryId, actorId);
    return asGM("loot.request", { entryId, actorId }, { offline: "No GM is connected to hand out the loot." });
  }

  /** Hand an item to an operative: it goes onto their sheet and leaves the pile, with a line in chat. */
  static async #give(entryId, actorId) {
    const entry = getLoot().items.find(e => e.id === entryId);
    const actor = game.actors.get(actorId);
    if ( !entry || !actor ) return;
    await changeLoot(l => {
      l.items = l.items.filter(e => e.id !== entryId);
      return l;
    });
    await giveItem(actor, entry.data);
    const qty = Number(entry.data.system?.quantity) || 0;
    await ChatMessage.implementation.create({
      speaker: { alias: "Loot" },
      content: `<div class="irop-card"><p class="summary"><i class="fa-solid fa-sack-dollar"></i> ${foundry.utils.escapeHTML(actor.name)} takes ${(qty > 1) ? `${qty} x ` : ""}${foundry.utils.escapeHTML(entry.data.name)}.</p></div>`
    });
  }

  static async #onRemove(event, target) {
    const entryId = target.closest("[data-entry-id]")?.dataset.entryId;
    if ( !game.user.isGM || !entryId ) return;
    return changeLoot(l => {
      l.items = l.items.filter(e => e.id !== entryId);
      return l;
    });
  }

  /** Split every currency evenly across the squad; what does not divide stays in the pile. */
  static async #onSplit() {
    if ( !game.user.isGM ) return;
    const squad = getSquad();
    if ( !squad.length ) return ui.notifications.warn("No operatives are deployed to split it between.");
    const loot = getLoot();
    const shares = {};
    const left = {};
    for ( const key of Object.keys(LOOT_CURRENCIES) ) {
      const s = splitCurrency(loot.currency[key], squad.length);
      shares[key] = s.each;
      left[key] = s.left;
    }
    if ( !Object.values(shares).some(n => n > 0) ) return ui.notifications.warn("Not enough to give everyone at least 1.");
    for ( const actor of squad ) {
      const update = {};
      for ( const [key, n] of Object.entries(shares) ) if ( n ) update[`system.wealth.${key}`] = (Number(actor.system.wealth?.[key]) || 0) + n;
      await actor.update(update);
    }
    await changeLoot(l => {
      l.currency = left;
      return l;
    });
    const parts = Object.entries(shares).filter(([, n]) => n).map(([k, n]) => `${n} ${LOOT_CURRENCIES[k]}`).join(", ");
    const kept = Object.entries(left).filter(([, n]) => n).map(([k, n]) => `${n} ${LOOT_CURRENCIES[k]}`).join(", ");
    await ChatMessage.implementation.create({
      speaker: { alias: "Loot" },
      content: `<div class="irop-card"><p class="summary"><i class="fa-solid fa-coins"></i> Split across the squad: ${parts} each to ${squad.map(a => foundry.utils.escapeHTML(a.name)).join(", ")}.${kept ? ` Left in the pile: ${kept}.` : ""}</p></div>`
    });
  }

  static async #onOpenToSquad() {
    if ( !game.user.isGM ) return;
    if ( !getSquad().length ) return ui.notifications.warn("No operatives are deployed. Drag the squad into the Control Center first.");
    return changeLoot(l => {
      l.open = true;
      return l;
    });
  }

  static async #onCloseLoot() {
    if ( !game.user.isGM ) return;
    return changeLoot(l => {
      l.open = false;
      return l;
    });
  }

  /** Empty the pile for the next fight, after a confirm. */
  static async #onClear() {
    if ( !game.user.isGM ) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Clear the loot" },
      content: "<p>Empty the pile? Anything not handed out is lost, and it closes for the squad.</p>"
    });
    if ( ok ) return game.settings.set("irop", "loot", emptyLoot());
  }
}
