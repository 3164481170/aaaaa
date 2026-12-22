import type { EventChoice, EventDefinition, EventEffect, EventId, StoryId, WorldVariables } from '../../types/events'

export const initialWorld: WorldVariables = {
  radioAwareness: 0, groundwaterContamination: 0, crewStress: 0,
  externalHeat: 10, bunkerGloom: 16, falloutIntensity: 26, warlordAttention: 4, scavengerTrust: 28,
}

export const storySources: Record<StoryId, string> = {
  door: '门岗记录', pipes: '地下勘察', lungs: '医务档案', radio: '短波抄报',
}

export const influence = (variable: keyof WorldVariables, delta: number): EventEffect =>
  ({ kind: 'world', variable, delta })

export const remember = (flag: string): EventEffect => ({ kind: 'flag', flag })

export function follow(next: EventId, flag: string, effects: readonly EventEffect[] = []) {
  return { next, flag, after: [9, 11] as const, effects }
}

export function answer(id: string, label: string, intuition: string,
  effects: readonly EventEffect[] = [], delayedFlags: EventChoice['delayedFlags'] = []): EventChoice {
  return { id, label, intuition, effects, delayedFlags }
}

export function story(storyId: StoryId, stage: 1 | 2 | 3 | 4,
  text: Omit<Extract<EventDefinition, { kind: 'story' }>, 'kind' | 'story' | 'stage'>): EventDefinition {
  return { ...text, kind: 'story', story: storyId, stage }
}
