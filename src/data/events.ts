import type { EventDefinition, EventId, WorldVariables } from '../types/events'
import { surfaceZones } from './surface'

export const initialWorld: WorldVariables = {
  radioAwareness: 0, groundwaterContamination: 0, crewStress: 0,
}

export const events: Record<EventId, EventDefinition> = {
  radioReport: {
    title: '断续的无线电呼叫', description: '有人在短波里反复呼叫附近的避难所。',
    conditions: [{ kind: 'day', min: 2 }], cooldownDays: 5, baseWeight: 8, repeatWeightMultiplier: 0.5,
    choices: [
      { id: 'reply', label: '回报收到信号', intuition: '他们或许掌握附近的消息。',
        effects: [{ kind: 'world', variable: 'radioAwareness', delta: 1 }],
        delayedFlags: [{ flag: 'radioReply', afterDays: 2, effects: [] }] },
      { id: 'listen', label: '静默监听', effects: [], delayedFlags: [] },
    ],
  },
  railCoordinates: {
    title: '检修场方位', description: '对方提供了一处检修场的坐标，通往东门的道路暂时可走。',
    conditions: [{ kind: 'flag', flag: 'radioReply', present: true }],
    cooldownDays: 8, baseWeight: 10, repeatWeightMultiplier: 0.25,
    choices: [
      { id: 'record', label: '把路线记入出勤地图',
        effects: [{ kind: 'flag', flag: surfaceZones.railDepot.access.flag, durationDays: surfaceZones.railDepot.access.durationDays }],
        delayedFlags: [] },
    ],
  },
  turbidWater: {
    title: '沉淀桶发灰', description: '净水员报告取水口的沉淀物比平时多。',
    conditions: [{ kind: 'weather', is: 'acidRain' }],
    cooldownDays: 4, baseWeight: 6, repeatWeightMultiplier: 0.7,
    choices: [
      { id: 'isolate', label: '隔离可疑水批', intuition: '现有储水或许撑得住。',
        effects: [{ kind: 'resources', delta: { water: -4 } }], delayedFlags: [] },
      { id: 'continue', label: '维持配给',
        effects: [], delayedFlags: [{ flag: 'waterResidue', afterDays: 2,
          effects: [{ kind: 'world', variable: 'groundwaterContamination', delta: 2 }] }] },
    ],
  },
  crewRelief: {
    title: '有人主动接班', description: '曾一起下井的人在医务室外等着，提出替伤员守完余下的班。',
    conditions: [{ kind: 'flag', flag: 'crewBond', present: true }],
    cooldownDays: 5, baseWeight: 6, repeatWeightMultiplier: .6,
    choices: [{ id: 'authorize', label: '同意代班', intuition: '他们会互相照料。',
      effects: [], delayedFlags: [{ flag: 'reliefArranged', afterDays: 1,
        effects: [{ kind: 'world', variable: 'crewStress', delta: -4 }] }] }],
  },
  silentMess: {
    title: '餐桌上的空位', description: '两名值班员错开了领饭时间，交接记录也开始越写越短。',
    conditions: [{ kind: 'flag', flag: 'crewTension', present: true },
      { kind: 'world', variable: 'crewStress', min: 35 }],
    cooldownDays: 4, baseWeight: 8, repeatWeightMultiplier: .55,
    choices: [{ id: 'space', label: '临时错开两人的班次', intuition: '让他们喘口气。',
      effects: [], delayedFlags: [{ flag: 'handoverAdjusted', afterDays: 1,
        effects: [{ kind: 'world', variable: 'crewStress', delta: -3 }] }] }],
  },
}
