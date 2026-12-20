import { filter, find, groupBy, map, minBy, partition, sortBy } from 'lodash';
import { t } from 'ttag';

import { Pack } from '@actions/types';
import { cycleName, getPackChapter, reprintPackToPack, SPECIAL_PACKS } from '@app_constants';

export type CheckState = { [pack_code: string]: boolean | undefined };

export interface PackEntry {
  code: string;
  /** Pack code used for the icon. */
  icon: string;
  name: string;
}

export interface SingleItem {
  type: 'single';
  key: string;
  pack: PackEntry;
}

export interface CoreItem {
  type: 'core';
  key: string;
}

export interface CycleItem {
  type: 'cycle';
  key: string;
  name: string;
  /** The packs the select-all circle writes and the "n of m" counts. */
  packs: PackEntry[];
  /** Original release packs of a reprinted cycle, selected one by one. */
  original?: {
    year?: string;
    packs: PackEntry[];
  };
}

export type CollectionItem = SingleItem | CoreItem | CycleItem;

export interface ChapterSection {
  key: string;
  title: string;
  items: CollectionItem[];
}

/**
 * Unofficial content (fan-made campaigns, scenarios, investigators, ...). The server may give these
 * packs a chapter, so they are recognized by code/cycle instead, and get their own sections.
 */
export function isFanMade(pack: Pack): boolean {
  return pack.code.startsWith('z') || pack.cycle_position >= 100;
}

function chapterSortOrder(chapter: number | undefined): number {
  switch (chapter) {
    case 2: return 0;
    case 1: return 1;
    default: return 2;
  }
}

function chapterLabel(chapter: number | undefined): string {
  switch (chapter) {
    case 2: return t`Chapter 2`;
    case 1: return t`Chapter 1`;
    default: return t`Fan-Made`;
  }
}

function shortName(name: string, cycle: string): string {
  if (name.length > cycle.length + 1 && name.startsWith(`${cycle} `)) {
    return name.substring(cycle.length + 1);
  }
  return name;
}

function packEntry(pack: Pack, cycle?: string): PackEntry {
  return {
    code: pack.code,
    icon: pack.code,
    name: cycle ? shortName(pack.name, cycle) : pack.name,
  };
}

/**
 * Builds the chapter → cycle/pack structure for the collection screen.
 *
 * - Collection mode: a cycle with reprint products (SPECIAL_PACKS) shows the products as its
 *   "current release", and its DB packs as the "original release".
 * - Draft mode: campaign cycles collapse to one row writing the cycle's lead pack (as before).
 */
export function buildSections(packs: Pack[], draftMode: boolean): ChapterSection[] {
  const relevant = filter(packs, pack =>
    pack.code !== 'books' &&
    !pack.reprint &&
    (!draftMode || pack.cycle_position < 70)
  );
  const [fanPacks, officialPacks] = partition(relevant, isFanMade);
  const groups = groupBy(officialPacks, pack => `${pack.cycle_position}_ch${getPackChapter(pack) ?? 'none'}`);
  const sortedKeys = sortBy(Object.keys(groups), [
    key => chapterSortOrder(getPackChapter(groups[key][0])),
    key => groups[key][0].cycle_position,
  ]);
  const sections: ChapterSection[] = [];
  let current: ChapterSection | undefined;
  for (const key of sortedKeys) {
    const group = sortBy(groups[key], pack => pack.position);
    const chapter = getPackChapter(group[0]);
    const chapterKey = `chapter-${chapter ?? 'none'}`;
    if (!current || current.key !== chapterKey) {
      current = { key: chapterKey, title: chapterLabel(chapter), items: [] };
      sections.push(current);
    }
    current.items.push(...buildItems(key, group, draftMode));
  }
  // One section per fan-made cycle, one row per pack.
  const fanCycles = groupBy(fanPacks, pack => pack.cycle_position);
  for (const position of sortBy(Object.keys(fanCycles), Number)) {
    sections.push({
      key: `fan-${position}`,
      title: fanSectionTitle(position),
      items: map(sortBy(fanCycles[position], pack => pack.position), (pack): CollectionItem => ({
        type: 'single',
        key: pack.code,
        pack: packEntry(pack),
      })),
    });
  }
  return filter(sections, section => section.items.length > 0);
}

function fanSectionTitle(position: string): string {
  const name = cycleName(position);
  return name === 'Unknown' ? t`Fan-Made` : name;
}

function buildItems(key: string, group: Pack[], draftMode: boolean): CollectionItem[] {
  const cyclePosition = group[0].cycle_position;
  if (cyclePosition === 1) {
    // Core Set (2016) gets its own row (owned + 2×), everything else (Revised Core Set) is a single row.
    return map(group, (pack): CollectionItem => pack.code === 'core' ?
      { type: 'core', key: 'core' } :
      { type: 'single', key: pack.code, pack: packEntry(pack) }
    );
  }
  if (group.length === 1) {
    return [{ type: 'single', key: group[0].code, pack: packEntry(group[0]) }];
  }
  const name = cycleName(`${cyclePosition}`);
  if (draftMode && cyclePosition < 50) {
    // One row per campaign cycle, writing its lead pack (as getDraftPacks / the draft expects).
    const lead = find(group, pack => pack.position === 1) ?? group[0];
    return [{
      type: 'single',
      key,
      pack: { code: lead.code, icon: lead.code, name },
    }];
  }
  const reprints = draftMode ? [] : filter(SPECIAL_PACKS, reprint => reprint.cyclePosition === cyclePosition);
  if (reprints.length) {
    // Campaign Expansion first, then Investigator Expansion.
    const current = sortBy(map(reprints, reprintPackToPack), pack => pack.position === 1 ? 1 : 0);
    const firstRelease = minBy(filter(group, pack => !!pack.available), pack => pack.available);
    return [{
      type: 'cycle',
      key,
      name,
      packs: map(current, pack => packEntry(pack, name)),
      original: {
        year: firstRelease?.available?.substring(0, 4),
        packs: map(group, pack => packEntry(pack)),
      },
    }];
  }
  return [{
    type: 'cycle',
    key,
    name,
    packs: map(group, pack => packEntry(pack, name)),
  }];
}

export function matchesQuery(text: string, query: string): boolean {
  return text.toLocaleLowerCase().includes(query);
}

/** All codes that count towards the "n of m packs" summary; the Core Set (2016) counts once. */
export function countSelected(sections: ChapterSection[], checkState: CheckState): [number, number] {
  let selected = 0;
  let total = 0;
  for (const section of sections) {
    for (const item of section.items) {
      switch (item.type) {
        case 'core':
          total++;
          if (!checkState.no_core) {
            selected++;
          }
          break;
        case 'single':
          total++;
          if (checkState[item.pack.code]) {
            selected++;
          }
          break;
        case 'cycle':
          for (const pack of [...item.packs, ...(item.original?.packs ?? [])]) {
            total++;
            if (checkState[pack.code]) {
              selected++;
            }
          }
          break;
      }
    }
  }
  return [selected, total];
}
