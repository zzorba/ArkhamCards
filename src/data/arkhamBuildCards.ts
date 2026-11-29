import { filter, find, flatMap, forEach, isNil, keys, map, omit, omitBy, sortBy, values } from 'lodash';
import { t } from 'ttag';

import Card, { TranslationData } from './types/Card';
import DeckOption from './types/DeckOption';
import Database from './sqlite/Database';
import { Card_Type_Code_Enum, SingleCardFragment } from '@generated/graphql/apollo-schema';
import { DeckMeta, Slots } from '@actions/types';
import CustomizationOption from './types/CustomizationOption';
import DeckRequirement from './types/DeckRequirement';
import {
  ArkhamBuildDeckRequirements,
  ArkhamBuildFanMadeCard,
  ArkhamBuildFanMadeContent,
  ArkhamBuildHiddenSlots,
  ArkhamBuildRestrictions,
} from './types/ArkhamBuildFanMadeContent';

function cardTypeNames(): { [type_code: string]: string } {
  return {
    investigator: t`Investigator`,
    asset: t`Asset`,
    event: t`Event`,
    skill: t`Skill`,
    treachery: t`Treachery`,
    enemy: t`Enemy`,
    story: t`Story`,
    location: t`Location`,
  };
}

function factionNames(): { [faction_code: string]: string } {
  return {
    guardian: t`Guardian`,
    seeker: t`Seeker`,
    rogue: t`Rogue`,
    mystic: t`Mystic`,
    survivor: t`Survivor`,
    neutral: t`Neutral`,
    mythos: t`Mythos`,
  };
}

/**
 * Convert ArkhamDB style card requirements into the transposed sets format
 * that DeckRequirement.parse expects: [[code1, code2], [alternates...]].
 */
function simpleDeckRequirements(requirements: ArkhamBuildDeckRequirements) {
  const requiredCodes = keys(requirements.card);
  const alternates = flatMap(requiredCodes, code =>
    keys(requirements.card?.[code]).filter(alt => alt !== code)
  );
  const card = requiredCodes.length ? [
    requiredCodes,
    // Alternates are only expressible when there is a single required card.
    ...(requiredCodes.length === 1 && alternates.length ? [alternates] : []),
  ] : undefined;
  return {
    size: requirements.size,
    card,
    random: requirements.random,
  };
}

type ArkhamBuildCardFragment = SingleCardFragment & { translations: [] };
type PackData = TranslationData['packs'][string];

function fragmentFromArkhamBuildFanMade(
  raw: ArkhamBuildFanMadeCard,
  content: ArkhamBuildFanMadeContent
): { fragment: ArkhamBuildCardFragment; pack: PackData } | undefined {
  const type_code = find(values(Card_Type_Code_Enum), type => type === raw.type_code);
  if (!type_code) {
    return undefined;
  }
  const code = raw.code || raw.id;
  const pack_code = raw.pack_code || 'custom';
  const pack = content.packs?.[pack_code];
  const cycle = pack?.cycle_code ? content.cycles?.[pack.cycle_code] : undefined;
  const pack_name = pack?.real_name || pack?.name || t`Custom Content`;

  const fragment: ArkhamBuildCardFragment = {
    id: code,
    code,
    // Custom cards are never taboo'd, so they are visible under every taboo set.
    taboo_set_id: null,
    official: false,
    version: 1,
    translations: [],
    type_code,
    subtype_code: raw.subtype_code,
    faction_code: raw.faction_code,
    faction2_code: raw.faction2_code,
    faction3_code: raw.faction3_code,
    pack_code,
    pack_position: raw.position ?? 0,
    position: raw.position ?? 0,
    quantity: raw.quantity ?? 1,
    deck_limit: raw.deck_limit ?? (raw.type_code === 'investigator' ? 1 : 2),
    encounter_code: raw.encounter_code,
    encounter_position: raw.encounter_position,
    real_name: raw.real_name || raw.name,
    real_subname: raw.real_subname || raw.subname,
    real_pack_name: pack_name,
    real_text: raw.real_text || raw.text,
    real_traits: raw.real_traits || raw.traits,
    real_slot: raw.real_slot || raw.slot,
    real_flavor: raw.real_flavor || raw.flavor,
    real_back_name: raw.real_back_name || raw.back_name,
    real_back_subname: raw.real_back_subname || raw.back_subname,
    real_back_text: raw.real_back_text || raw.back_text,
    real_back_traits: raw.real_back_traits || raw.back_traits,
    real_back_flavor: raw.real_back_flavor || raw.back_flavor,
    real_customization_text: raw.real_customization_text || raw.customization_text,
    real_customization_change: raw.real_customization_change || raw.customization_change,
    customization_options: raw.customization_options,
    cost: raw.cost,
    xp: raw.xp,
    health: raw.health,
    sanity: raw.sanity,
    health_per_investigator: raw.health_per_investigator,
    is_unique: raw.is_unique,
    exceptional: raw.exceptional,
    myriad: raw.myriad,
    permanent: raw.permanent,
    double_sided: raw.double_sided,
    hidden: raw.hidden,
    exile: raw.exile,
    victory: raw.victory,
    vengeance: raw.vengeance,
    enemy_damage: raw.enemy_damage,
    enemy_horror: raw.enemy_horror,
    enemy_fight: raw.enemy_fight,
    enemy_evade: raw.enemy_evade,
    clues: raw.clues,
    clues_fixed: raw.clues_fixed,
    shroud: raw.shroud,
    doom: raw.doom,
    stage: raw.stage,
    tags: raw.tags,
    alternate_of_code: raw.alternate_of_code,
    duplicate_of_code: raw.duplicate_of_code,
    back_link_id: raw.back_link_id,
    illustrator: raw.illustrator,
    skill_willpower: raw.skill_willpower,
    skill_intellect: raw.skill_intellect,
    skill_combat: raw.skill_combat,
    skill_agility: raw.skill_agility,
    skill_wild: raw.skill_wild,
    deck_options: raw.deck_options,
    simple_deck_requirements: raw.deck_requirements ? simpleDeckRequirements(raw.deck_requirements) : undefined,
    side_deck_options: raw.side_deck_options,
    simple_side_deck_requirements: raw.side_deck_requirements ? simpleDeckRequirements(raw.side_deck_requirements) : undefined,
    restrictions: raw.restrictions,
    imageurl: raw.image_url || raw.thumbnail_url,
    backimageurl: raw.back_image_url || raw.back_thumbnail_url,
  };
  return {
    fragment,
    pack: {
      id: pack_code,
      code: pack_code,
      name: pack_name,
      position: pack?.position ?? 0,
      cycle_position: cycle?.position ?? 999,
      cycle_code: cycle?.code ?? pack_code,
      cycle_name: cycle?.real_name || cycle?.name || pack_name,
      known: 0,
      total: 0,
    },
  };
}

function cardFromArkhamBuildFanMade(
  raw: ArkhamBuildFanMadeCard,
  content: ArkhamBuildFanMadeContent
): Card | undefined {
  const front = fragmentFromArkhamBuildFanMade(raw, content);
  if (!front) {
    return undefined;
  }
  // A card's back can be a separate (hidden) card, which our database stores as its linked card.
  const backRaw = raw.back_link_id ? content.cards[raw.back_link_id] : undefined;
  const back = backRaw ? fragmentFromArkhamBuildFanMade(backRaw, content) : undefined;
  return Card.fromGraphQl({ ...front.fragment, linked_card: back?.fragment }, {
    lang: 'en',
    encounterSets: {},
    packs: {
      [front.pack.code]: front.pack,
      ...(back ? { [back.pack.code]: back.pack } : {}),
    },
    cardTypeNames: cardTypeNames(),
    subTypeNames: {},
    factionNames: factionNames(),
  });
}

/**
 * Write all of the custom cards in an arkham.build deck's fan_made_content
 * into the database, replacing any previous copies so edits made on
 * arkham.build are picked up the next time the deck is loaded.
 */
export async function upsertArkhamBuildCustomCards(
  db: Database,
  content: ArkhamBuildFanMadeContent
): Promise<Card[]> {
  const cards = flatMap(values(content.cards), raw => {
    const card = cardFromArkhamBuildFanMade(raw, content);
    return card ? [card] : [];
  });
  // Like the main card sync, a back is written as its front's linked card, and before the front.
  const backs = flatMap(cards, card => card.linked_card ? [card.linked_card] : []);
  const backCodes = new Set(map(backs, card => card.code));
  const others = filter(cards, card => !backCodes.has(card.code));
  await db.replaceCards(backs);
  await db.replaceCards(others);
  if (!cards.length) {
    return [];
  }
  // fromGraphQl produces plain objects; read back real Card instances for callers to cache.
  return await db.getCardsByCodes(cards.map(card => card.code));
}

export interface ParsedArkhamBuildMeta {
  meta: DeckMeta;
  fan_made_content?: ArkhamBuildFanMadeContent;
  hidden_slots?: ArkhamBuildHiddenSlots;
}

function isSlots(value: unknown): value is Slots {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parseHiddenSlots(value: unknown): ArkhamBuildHiddenSlots | undefined {
  if (!isSlots(value)) {
    return undefined;
  }
  const { slots, sideSlots, ignoreDeckLimitSlots, investigator_code } = value as { [key: string]: unknown };
  return {
    slots: isSlots(slots) ? slots : {},
    sideSlots: isSlots(sideSlots) ? sideSlots : null,
    ignoreDeckLimitSlots: isSlots(ignoreDeckLimitSlots) ? ignoreDeckLimitSlots : null,
    investigator_code: typeof investigator_code === 'string' ? investigator_code : null,
  };
}

/**
 * arkham.build stores meta as a JSON string that can contain nested objects.
 * Split out the known object valued keys so DeckMeta stays string-only.
 */
export function parseArkhamBuildMeta(metaJson: string | undefined): ParsedArkhamBuildMeta {
  if (!metaJson) {
    return { meta: {} };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(metaJson);
  } catch (e) {
    return { meta: {} };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { meta: {} };
  }
  const meta: DeckMeta = {};
  let fan_made_content: ArkhamBuildFanMadeContent | undefined;
  let hidden_slots: ArkhamBuildHiddenSlots | undefined;
  forEach(parsed, (value: unknown, key: string) => {
    if (key === 'fan_made_content') {
      if (value && typeof value === 'object' && 'cards' in value) {
        fan_made_content = value as ArkhamBuildFanMadeContent;
      }
    } else if (key === 'hidden_slots') {
      hidden_slots = parseHiddenSlots(value);
    } else if (typeof value === 'string') {
      meta[key] = value;
    }
  });
  return { meta, fan_made_content, hidden_slots };
}

/**
 * Build the fan_made_content entries for the given codes, drawing card, pack
 * and cycle data from any of the known content blobs.
 */
export function buildFanMadeContent(
  codes: string[],
  sources: (ArkhamBuildFanMadeContent | undefined)[]
): ArkhamBuildFanMadeContent | undefined {
  const result: ArkhamBuildFanMadeContent = { cards: {}, packs: {}, cycles: {}, encounter_sets: {} };
  forEach(codes, code => {
    forEach(sources, source => {
      const card = source?.cards[code];
      if (!source || !card) {
        return true;
      }
      result.cards[code] = card;
      const pack = card.pack_code ? source.packs?.[card.pack_code] : undefined;
      if (pack && result.packs) {
        result.packs[pack.code] = pack;
        const cycle = pack.cycle_code ? source.cycles?.[pack.cycle_code] : undefined;
        if (cycle && result.cycles) {
          result.cycles[cycle.code] = cycle;
        }
      }
      const encounterSet = card.encounter_code ? source.encounter_sets?.[card.encounter_code] : undefined;
      if (encounterSet && result.encounter_sets) {
        result.encounter_sets[encounterSet.code] = encounterSet;
      }
      return false;
    });
  });
  return keys(result.cards).length ? result : undefined;
}

function deckRequirementsToArkhamBuild(
  requirements: DeckRequirement | undefined,
  toUuid: (code: string) => string
): ArkhamBuildDeckRequirements | undefined {
  if (!requirements) {
    return undefined;
  }
  const required: { [code: string]: { [code: string]: string } } = {};
  forEach(requirements.card, requirement => {
    if (!requirement.code) {
      return;
    }
    const code = toUuid(requirement.code);
    required[code] = { [code]: code };
    forEach(requirement.alternates, alternate => {
      const alt = toUuid(alternate);
      required[code][alt] = alt;
    });
  });
  const random = flatMap(requirements.random, r => r.target && r.value ? [{ target: r.target, value: r.value }] : []);
  return {
    size: requirements.size,
    card: keys(required).length ? required : undefined,
    random: random.length ? random : undefined,
  };
}

// We store restrictions normalized as `#value#,#value#`. Like ArkhamDB, arkham.build expects
// lowercase traits, which is what normalizing leaves us with.
function denormalizeArray(normalized: string | undefined): string[] | undefined {
  const values = flatMap(normalized?.split(','), value => {
    const v = value.replace(/^#|#$/g, '');
    return v ? [v] : [];
  });
  return values.length ? values : undefined;
}

function restrictionsFromCard(
  card: Card,
  toUuid: (code: string) => string
): ArkhamBuildRestrictions | undefined {
  const investigator: { [code: string]: string } = {};
  forEach(card.restrictions_all_investigators, code => {
    const id = toUuid(code);
    investigator[id] = id;
  });
  const restrictions = omitBy({
    investigator: keys(investigator).length ? investigator : undefined,
    faction: denormalizeArray(card.restrictions_faction),
    trait: denormalizeArray(card.restrictions_trait),
  }, isNil);
  return keys(restrictions).length ? restrictions : undefined;
}

/**
 * We keep customizations parsed, so rebuild the raw ArkhamDB shape, and the
 * customization text from each option's title and text.
 */
function customizationsToArkhamBuild(options: CustomizationOption[] | undefined) {
  if (!options?.length) {
    return {};
  }
  const sorted = sortBy(options, option => option.index);
  const customization_text = map(sorted, option => {
    const boxes = '□'.repeat(Math.max(option.xp ?? 1, 1));
    return option.title ? `${boxes} <b>${option.title}</b> ${option.text ?? ''}` : `${boxes} ${option.text ?? ''}`;
  }).join('\n');
  const changes = map(sorted, option => option.text_edit ?? '');
  const customization_change = find(changes, change => !!change) ? changes.join('\n') : undefined;
  return {
    customization_options: map(sorted, option => omitBy({
      xp: option.xp,
      real_traits: option.real_traits,
      real_slot: option.real_slot,
      real_text: option.real_text,
      tags: option.tags,
      health: option.health,
      sanity: option.sanity,
      cost: option.cost,
      choice: option.choice,
      deck_limit: option.deck_limit,
      text_change: option.text_change,
      position: option.position,
      quantity: option.quantity,
      card: option.card ? deckOptionToArkhamBuild(option.card) : undefined,
    }, isEmptyValue)),
    customization_text,
    real_customization_text: customization_text,
    customization_change,
    real_customization_change: customization_change,
  };
}

const isEmptyValue = (value: unknown) => isNil(value) || (Array.isArray(value) && !value.length);

/**
 * DeckOption.parse renames `type` and `name` and fills every list with [], but
 * arkham.build treats any present list as a rule (an empty `deck_size_select`
 * discards the whole option), so write the raw ArkhamDB shape back out.
 */
function deckOptionToArkhamBuild(option: DeckOption): Record<string, unknown> {
  const { type_code, real_name, option_select, ...rest } = omit(option, ['dynamic_id']);
  return omitBy({
    ...rest,
    type: type_code,
    name: real_name,
    option_select: option_select ? map(option_select, select => omitBy({
      ...omit(select, ['real_name']),
      name: select.real_name,
    }, isEmptyValue)) : undefined,
  }, isEmptyValue);
}

function fanMadeCardFromCard(card: Card, uuid: string, toUuid: (code: string) => string, info?: CustomContentInfo): ArkhamBuildFanMadeCard {
  // arkham.build builds decks from the English `real_*` fields. We don't keep English subname,
  // flavor or back text, so those `real_*` fields are left out rather than filled with a translation.
  const name = card.real_name || card.name;
  const text = card.real_text || card.text;
  const traits = card.real_traits || card.traits;
  const slot = card.real_slot || card.slot;
  const back_traits = card.real_back_traits || card.back_traits;
  const linkedUuid = card.linked_card?.uuid;
  const result: ArkhamBuildFanMadeCard = {
    id: uuid,
    code: uuid,
    name,
    real_name: name,
    subname: card.subname,
    type_code: card.type_code,
    subtype_code: card.subtype_code,
    faction_code: card.faction_code || 'neutral',
    faction2_code: card.faction2_code,
    faction3_code: card.faction3_code,
    text,
    real_text: text,
    flavor: card.flavor,
    back_name: card.back_name,
    back_subname: card.back_subname,
    back_text: card.back_text,
    back_flavor: card.back_flavor,
    traits,
    real_traits: traits,
    back_traits,
    real_back_traits: back_traits,
    slot,
    real_slot: slot,
    pack_code: packUuid(card.pack_code, info),
    encounter_code: card.encounter_code ? encounterSetUuid(card.encounter_code, info) : undefined,
    encounter_position: card.encounter_position,
    position: card.position,
    quantity: card.quantity,
    deck_limit: card.deck_limit,
    cost: card.cost,
    xp: card.xp,
    health: card.health,
    sanity: card.sanity,
    health_per_investigator: card.health_per_investigator,
    is_unique: card.is_unique,
    exceptional: card.exceptional,
    myriad: card.myriad,
    permanent: card.permanent,
    double_sided: card.double_sided,
    hidden: card.hidden,
    exile: card.exile,
    victory: card.victory,
    vengeance: card.vengeance,
    enemy_damage: card.enemy_damage,
    enemy_horror: card.enemy_horror,
    enemy_fight: card.enemy_fight,
    enemy_evade: card.enemy_evade,
    clues: card.clues,
    clues_fixed: card.clues_fixed,
    shroud: card.shroud,
    doom: card.doom,
    stage: card.stage,
    tags: card.tags?.length ? card.tags : undefined,
    image_url: card.imageurl,
    // Without a thumbnail arkham.build looks for an official one by uuid, which never exists.
    thumbnail_url: card.thumbnail_url || card.imageurl,
    back_image_url: card.backimageurl,
    back_thumbnail_url: card.backimageurl,
    illustrator: card.illustrator,
    skill_willpower: card.skill_willpower,
    skill_intellect: card.skill_intellect,
    skill_combat: card.skill_combat,
    skill_agility: card.skill_agility,
    skill_wild: card.skill_wild,
    deck_options: card.deck_options?.length ? map(card.deck_options, deckOptionToArkhamBuild) : undefined,
    deck_requirements: deckRequirementsToArkhamBuild(card.deck_requirements, toUuid),
    side_deck_options: card.side_deck_options?.length ? map(card.side_deck_options, deckOptionToArkhamBuild) : undefined,
    side_deck_requirements: deckRequirementsToArkhamBuild(card.side_deck_requirements, toUuid),
    restrictions: restrictionsFromCard(card, toUuid),
    ...customizationsToArkhamBuild(card.customization_options),
    back_link_id: linkedUuid || undefined,
    bonded_to: card.bonded_name,
    bonded_count: card.bonded_name ? card.quantity : undefined,
    alternate_of_code: card.alternate_of_code ? toUuid(card.alternate_of_code) : undefined,
    duplicate_of_code: card.duplicate_of_code ? toUuid(card.duplicate_of_code) : undefined,
    official: false,
  };
  // sqlite hands back nulls for empty columns; leave those keys out entirely.
  return omitBy(result, isNil) as ArkhamBuildFanMadeCard;
}

export interface CustomContentEntry {
  icon_url?: string;
  uuid?: string;
}

export interface CustomContentInfo {
  packs: { [code: string]: CustomContentEntry | undefined };
  encounterSets: { [code: string]: CustomContentEntry | undefined };
}

// arkham.build keys fan-made packs and encounter sets by uuid; fall back to our code when there is none.
function packUuid(code: string, info?: CustomContentInfo): string {
  return info?.packs[code]?.uuid || code;
}

function encounterSetUuid(code: string, info?: CustomContentInfo): string {
  return info?.encounterSets[code]?.uuid || code;
}

// Shown for any custom pack or encounter set that has no icon of its own.
export const DEFAULT_CUSTOM_ICON_URL = 'https://img2.arkhamcards.com/encounter_icons/default.png';

/**
 * Build fan_made_content for our own custom cards, keyed by their uuid as
 * arkham.build expects. Cards without a uuid are skipped.
 */
export function fanMadeContentFromCards(cards: Card[], info?: CustomContentInfo): ArkhamBuildFanMadeContent | undefined {
  const uuids: { [code: string]: string } = {};
  forEach(cards, card => {
    if (card.uuid) {
      uuids[card.code] = card.uuid;
    }
  });
  const toUuid = (code: string) => uuids[code] || code;
  // arkham.build expects a card used as another card's back to be hidden.
  const backCodes = new Set(flatMap(cards, card => card.linked_card ? [card.linked_card.code] : []));
  const result: ArkhamBuildFanMadeContent = { cards: {}, packs: {}, cycles: {}, encounter_sets: {} };
  forEach(cards, card => {
    const uuid = uuids[card.code];
    if (!uuid) {
      return;
    }
    const fanMadeCard = fanMadeCardFromCard(card, uuid, toUuid, info);
    result.cards[uuid] = backCodes.has(card.code) ? { ...fanMadeCard, hidden: true } : fanMadeCard;
    // arkham.build requires real_name and position; the defaults match how it loads fan-made projects.
    const pack_code = packUuid(card.pack_code, info);
    if (result.packs && !result.packs[pack_code]) {
      const name = card.pack_name || card.pack_code;
      result.packs[pack_code] = {
        code: pack_code,
        name,
        real_name: name,
        cycle_code: card.cycle_code,
        position: 1,
        icon_url: info?.packs[card.pack_code]?.icon_url || DEFAULT_CUSTOM_ICON_URL,
        official: false,
      };
    }
    if (card.cycle_code && result.cycles && !result.cycles[card.cycle_code]) {
      const name = card.cycle_name || card.cycle_code;
      result.cycles[card.cycle_code] = {
        code: card.cycle_code,
        name,
        real_name: name,
        position: 999,
        official: false,
      };
    }
    const encounter_code = card.encounter_code ? encounterSetUuid(card.encounter_code, info) : undefined;
    if (card.encounter_code && encounter_code && result.encounter_sets && !result.encounter_sets[encounter_code]) {
      const name = card.encounter_name || card.encounter_code;
      result.encounter_sets[encounter_code] = {
        code: encounter_code,
        name,
        real_name: name,
        pack_code,
        icon_url: info?.encounterSets[card.encounter_code]?.icon_url || DEFAULT_CUSTOM_ICON_URL,
      };
    }
  });
  return keys(result.cards).length ? result : undefined;
}

export function mergeFanMadeContent(
  a: ArkhamBuildFanMadeContent | undefined,
  b: ArkhamBuildFanMadeContent | undefined
): ArkhamBuildFanMadeContent | undefined {
  if (!a || !b) {
    return a || b;
  }
  return {
    cards: { ...a.cards, ...b.cards },
    packs: { ...a.packs, ...b.packs },
    cycles: { ...a.cycles, ...b.cycles },
    encounter_sets: { ...a.encounter_sets, ...b.encounter_sets },
  };
}

// arkham.build meta keys that name a card in the key itself, e.g. `cus_<code>`.
const CODE_KEY_PREFIXES = ['cus_', 'attachments_', 'annotation_', 'card_pool_extension_'];
// Meta values that hold a card code, or a comma separated list of them.
const CODE_VALUE_KEYS = new Set(['alternate_front', 'alternate_back', 'transform_into', 'extra_deck']);
const CARD_POOL_CARD_PREFIX = 'card:';

function mapMetaValue(key: string, value: string, remap: (code: string) => string): string {
  if (CODE_VALUE_KEYS.has(key) || key.startsWith('attachments_')) {
    return map(value.split(','), remap).join(',');
  }
  if (key.startsWith('card_pool_extension_')) {
    // Entries are pack codes or `card:<code>`.
    return map(value.split(','), entry => entry.startsWith(CARD_POOL_CARD_PREFIX) ?
      `${CARD_POOL_CARD_PREFIX}${remap(entry.substring(CARD_POOL_CARD_PREFIX.length))}` :
      entry
    ).join(',');
  }
  return value;
}

function mapMetaKey(key: string, remap: (code: string) => string): string {
  const prefix = find(CODE_KEY_PREFIXES, p => key.startsWith(p));
  return prefix ? `${prefix}${remap(key.substring(prefix.length))}` : key;
}

/**
 * Every card code referenced by deck meta, in keys or values.
 */
export function metaCardCodes(meta: DeckMeta | undefined): string[] {
  const codes: string[] = [];
  const collect = (code: string) => {
    if (code) {
      codes.push(code);
    }
    return code;
  };
  forEach(meta, (value, key) => {
    mapMetaKey(key, collect);
    if (value) {
      mapMetaValue(key, value, collect);
    }
  });
  return codes;
}

/**
 * Rewrite the card codes in deck meta (keys and values) using the given mapping,
 * leaving anything unmapped as is.
 */
export function remapMetaCodes(meta: DeckMeta, codes: { [code: string]: string }): DeckMeta {
  const remap = (code: string) => codes[code] || code;
  const result: DeckMeta = {};
  forEach(meta, (value, key) => {
    result[mapMetaKey(key, remap)] = value ? mapMetaValue(key, value, remap) : value;
  });
  return result;
}
