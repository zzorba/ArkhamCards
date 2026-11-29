// Shapes of the `fan_made_content` blob that arkham.build embeds in a deck's meta.

export interface ArkhamBuildDeckRequirements {
  size?: number;
  // ArkhamDB style: { [requiredCode]: { [requiredCode]: requiredCode, [alternateCode]: alternateCode } }
  card?: { [code: string]: { [code: string]: string } };
  random?: { target: string; value: string }[];
}

export interface ArkhamBuildRestrictions {
  investigator?: { [code: string]: string };
  faction?: string[];
  trait?: string[];
}

export interface ArkhamBuildFanMadeCard {
  id: string;
  code: string;
  name: string;
  real_name?: string;
  subname?: string;
  real_subname?: string;
  type_code: string;
  subtype_code?: string;
  faction_code: string;
  faction2_code?: string;
  faction3_code?: string;
  text?: string;
  real_text?: string;
  back_text?: string;
  real_back_text?: string;
  back_name?: string;
  real_back_name?: string;
  back_subname?: string;
  real_back_subname?: string;
  traits?: string;
  real_traits?: string;
  back_traits?: string;
  real_back_traits?: string;
  slot?: string;
  real_slot?: string;
  pack_code?: string;
  encounter_code?: string;
  encounter_position?: number;
  position?: number;
  quantity?: number;
  deck_limit?: number;
  cost?: number;
  xp?: number;
  health?: number;
  sanity?: number;
  health_per_investigator?: boolean;
  is_unique?: boolean;
  exceptional?: boolean;
  myriad?: boolean;
  permanent?: boolean;
  double_sided?: boolean;
  image_url?: string;
  thumbnail_url?: string;
  back_image_url?: string;
  back_thumbnail_url?: string;
  flavor?: string;
  real_flavor?: string;
  back_flavor?: string;
  real_back_flavor?: string;
  illustrator?: string;
  skill_willpower?: number;
  skill_intellect?: number;
  skill_combat?: number;
  skill_agility?: number;
  skill_wild?: number;
  deck_options?: Record<string, unknown>[];
  deck_requirements?: ArkhamBuildDeckRequirements;
  side_deck_options?: Record<string, unknown>[];
  side_deck_requirements?: ArkhamBuildDeckRequirements;
  restrictions?: ArkhamBuildRestrictions;
  customization_options?: Record<string, unknown>[];
  customization_text?: string;
  real_customization_text?: string;
  customization_change?: string;
  real_customization_change?: string;
  // The code of the hidden card that is this card's back.
  back_link_id?: string;
  hidden?: boolean;
  // Name of the card this card is bonded to, and how many copies come with it.
  bonded_to?: string;
  bonded_count?: number;
  tags?: string[];
  exile?: boolean;
  victory?: number;
  vengeance?: number;
  enemy_damage?: number;
  enemy_horror?: number;
  enemy_fight?: number;
  enemy_evade?: number;
  clues?: number;
  clues_fixed?: boolean;
  shroud?: number;
  doom?: number;
  stage?: number;
  alternate_of_code?: string;
  duplicate_of_code?: string;
  official?: boolean;
}

export interface ArkhamBuildFanMadePack {
  code: string;
  name: string;
  real_name?: string;
  cycle_code?: string;
  position?: number;
  icon_url?: string;
  official?: boolean;
}

export interface ArkhamBuildFanMadeCycle {
  code: string;
  name: string;
  real_name?: string;
  position?: number;
  official?: boolean;
}

export interface ArkhamBuildFanMadeEncounterSet {
  code: string;
  name: string;
  real_name?: string;
  pack_code?: string;
  icon_url?: string;
}

export interface ArkhamBuildFanMadeContent {
  cards: { [code: string]: ArkhamBuildFanMadeCard };
  packs?: { [code: string]: ArkhamBuildFanMadePack };
  cycles?: { [code: string]: ArkhamBuildFanMadeCycle };
  encounter_sets?: { [code: string]: ArkhamBuildFanMadeEncounterSet };
}

// Where arkham.build keeps the fan-made cards of an ArkhamDB deck, which ArkhamDB itself cannot store.
export interface ArkhamBuildHiddenSlots {
  slots: { [code: string]: number };
  sideSlots: { [code: string]: number } | null;
  ignoreDeckLimitSlots: { [code: string]: number } | null;
  investigator_code: string | null;
}
