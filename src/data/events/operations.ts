import type { EventChoice, EventDefinition, EventEffect } from '../../types/events'
import { answer, influence, remember } from './definitions'

const operation = (source: string, title: string, description: string, choices: readonly EventChoice[], onPresent?: readonly EventEffect[]): EventDefinition =>
  ({ kind: 'operation', source, title, description, choices, ...(onPresent ? { onPresent } : {}) })

const openColdstore = answer('route', '复核冷库坐标，打开出勤窗口', '余下的路况只够核对几天。',
  [{ kind: 'unlockZone', zone: 'coldstore' }])
const openSignal = answer('route', '把抄报坐标交给外勤小队', '对岸的路标随时可能被灰埋没。',
  [{ kind: 'unlockZone', zone: 'signalBunker' }])
const wait = answer('wait', '把线索留在值班簿', '下一班可以再尝试核对路线。')

export const operationsEvents = {
  coldstoreLead: operation('医务紧急通报', '最后一张冷库交接单',
    '医务铺的咳声传到了值班桌。常备药只能缓解症状，病情还在加重。一张旧交接单写着：疾控中心冷库保留了一只密封应急诊疗箱。门岗拿到了最近一次可用的进场路线。',
    [openColdstore, wait], [{ kind: 'operation', action: 'beginCrisis' }]),
  coldstoreRetry: operation('门岗复核', '冷库有了新的进场路线',
    '早班带回了一条刚核对过的小路。医务室还在等那只密封的箱子。',
    [openColdstore, wait]),
  coldstoreReturn: operation('回站交接', '把箱子交给医务铺',
    '搬运员把未开封的诊疗箱放在医务桌上。病房还亮着灯，值班员在交接单上划去了“等待外援”。',
    [answer('handover', '签收诊疗箱，结束紧急通报', '治疗可以接续，伤病员仍需休养。',
      [{ kind: 'operation', action: 'endCrisis' }, influence('bunkerGloom', -12)])]),
  tapeLead: operation('短波抄报', '旧转接站的最后一班',
    '同一段值班呼号在深夜反复出现，北坡巡队也在问这件事。一名退役报务员认出了转接地下间的旧坐标：交接柜里应该还有一卷加密值班磁带。',
    [openSignal, wait]),
  tapeRetry: operation('短波抄报', '转接站路线重新校验',
    '报务员再次找到了附近的地标。那卷值班磁带仍留在外勤清单上。',
    [openSignal, wait]),
  tapeReturn: operation('回站交接', '磁带盒内侧的署名',
    '外勤把加密值班磁带放到报务桌上。盒盖写着几位临时转移居民的署名，还有一段供原值班员辨认的呼号。',
    [answer('archive', '封存原带，向旧值班员核对署名', '会有人在以后班次回复。',
      [{ kind: 'operation', action: 'archiveTape' }, influence('scavengerTrust', 7)],
      [{ flag: 'tapeReceipt', after: [1, 3], next: 'tapeBroadcast' }])]),
  tapeBroadcast: operation('短波抄报', '没有盖章的回执',
    '老值班员确认了署名。地图上那些看似空白的班次曾用于安顿临时撤离的居民。有人请你把旧路留给还在迁徙的人。',
    [answer('share', '把回执转交沿线商队', '往来的路会多几双照应的眼睛。',
      [remember('tapeShared'), influence('scavengerTrust', 13), influence('warlordAttention', 5)]),
    answer('shelter', '封存归队者名册', '门岗暂时不再提起这段频率。',
      [remember('tapeProtected'), influence('externalHeat', -10)])]),
  caravanBarter: operation('商队来函', '围墙外的货运单',
    '拖橇停在门岗旧路标旁。商队愿意拿防毒滤芯和干粮换废料，补齐下一程的修补件。',
    [{ ...answer('trade', '用废料换干粮与滤芯', '工坊会腾出一些库存。',
      [{ kind: 'resources', delta: { scrap: -5, filters: 2, food: 4 } }, influence('scavengerTrust', 8)]),
      conditions: [{ kind: 'resource', resource: 'scrap', min: 5 }] },
    answer('decline', '谢绝交易，留一份路况给商队', '来往机会还要等下一班。', [influence('scavengerTrust', 1)])]),
  warlordLevy: operation('北坡来函', '巡队开来的保价收条',
    '北坡巡队把一张盖章收条塞进门槽，要求交出柴油和口粮。信上说交付之后，路口的巡查会少些。',
    [{ ...answer('pay', '从库房缴付这次索取', '门口可能暂时消停，库存会吃紧。',
      [{ kind: 'resources', delta: { diesel: -4, food: -5 } }, { kind: 'flag', flag: 'patrolTruce', durationDays: 6 },
        influence('warlordAttention', -12), influence('externalHeat', -4)]),
      conditions: [{ kind: 'resource', resource: 'diesel', min: 4 }, { kind: 'resource', resource: 'food', min: 5 }] },
    answer('refuse', '闭门退回收条', '巡队可能把这里当成下一次目标。',
      [influence('warlordAttention', 18), influence('externalHeat', 10)])]),
  gateAlarm: operation('入口战备通报', '防爆门外有人逼近',
    '观察员看见风雪后有人围住入口。来者已经开始试探门体，门岗请求指挥官接管防线。',
    [answer('defend', '封锁顶层并接管门防', '排定的守卫和预置设施将投入防守。',
      [{ kind: 'operation', action: 'startRaid' }])]),
}
