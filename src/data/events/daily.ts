import type { EventChoice, EventCondition, EventDefinition, EventEffect, EventId } from '../../types/events'
import { answer, influence as w, remember as flag } from './definitions'

type Family = Extract<EventDefinition, { kind: 'daily' }>['family']
const tuning: Record<Family, { cooldownDays: number; baseWeight: number; repeatWeightMultiplier: number }> = {
  crew: { cooldownDays: 34, baseWeight: 9, repeatWeightMultiplier: .52 },
  utilities: { cooldownDays: 32, baseWeight: 10, repeatWeightMultiplier: .48 },
  weather: { cooldownDays: 36, baseWeight: 8, repeatWeightMultiplier: .55 },
  supplies: { cooldownDays: 33, baseWeight: 9, repeatWeightMultiplier: .53 },
  signal: { cooldownDays: 35, baseWeight: 7, repeatWeightMultiplier: .50 },
}

function daily(family: Family, title: string, description: string, choices: readonly EventChoice[],
  conditions: readonly EventCondition[] = []): EventDefinition {
  return { kind: 'daily', family, title, description, choices,
    conditions: [{ kind: 'day', min: 2 }, { kind: 'population', min: 1 }, ...conditions], ...tuning[family] }
}

function later(flag: string, ...effects: EventEffect[]) {
  return [{ flag, after: [1, 3] as const, effects }]
}

const morale = (delta: number): EventEffect => ({ kind: 'vital', target: 'person', vital: 'morale', delta })
const crew = (delta: number): EventEffect => ({ kind: 'vital', target: 'crew', vital: 'morale', delta })

export const dailyEvents = {
  turbidWater: daily('utilities', '沉淀桶发灰',
    '取水口流出带灰的沉淀。{{person}}（{{trait}}）让{{other}}扣住水桶签字条。眼下账面最紧的是{{scarce}}，再扣库存并不轻松。', [
      answer('isolate', '隔离可疑水批', '现有储水要挨一阵。', [], later('turbidIsolated',
        { kind: 'resources', delta: { water: -4 } }, w('groundwaterContamination', -4))),
      answer('observe', '分开标记水桶，留样再看', '来路仍不确定。', [w('groundwaterContamination', 4)]),
    ], [{ kind: 'any', of: [{ kind: 'weather', is: 'acidRain' }, { kind: 'world', variable: 'groundwaterContamination', min: 10 }] }]),
  crewRelief: daily('crew', '有人主动接班',
    '履历标着{{trait}}的{{person}}把轮班表拉近，说愿意替{{other}}守后半夜。柜里余下的{{scarce}}会让交接变得很紧。', [
      answer('authorize', '同意代班，补记休息时段', '互助之外，也要留意透支。', [w('bunkerGloom', -5)],
        later('reliefArranged', { kind: 'vital', target: 'other', vital: 'stamina', delta: 8 })),
      answer('pair', '暂时安排两人结伴交接', '接班更稳，休息会被推迟。', [], later('pairedRelief', morale(3))),
    ], [{ kind: 'flag', flag: 'crewBond' }]),
  silentMess: daily('crew', '餐桌上的空位',
    '{{person}}平时有{{trait}}这一面。早上，{{other}}拿走了座位旁的杯子，只留下写着“{{scarce}}”的领用签。两人交接时连眼神都错开。', [
      answer('mediate', '错开领餐并安排当面交接', '需要一点耐心，可能缓和关系。', [],
        later('handoverAdjusted', w('bunkerGloom', -6), crew(2))),
      answer('duty', '维持原排班，书面交接', '工位能照常轮转，隔阂可能留下。', [w('bunkerGloom', 4)]),
    ], [{ kind: 'flag', flag: 'crewTension' }]),
  tinBell: daily('crew', '做成铃的罐头盒',
    '{{person}}（{{trait}}）用空罐做了提醒铃。{{other}}嫌这声音像地表警报，特别是账上{{scarce}}又快见底。', [
      answer('keep', '保留晨班铃，夜里改用敲门', '班次更清楚，有人还需要适应。', [], later('tinBellRoutine', crew(2))),
      answer('wrap', '用布包住提醒铃', '夜间安静些，交接得多走几步。', [w('bunkerGloom', -2)]),
    ], [{ kind: 'day', max: 29 }]),
  dustSeal: daily('weather', '门封上的浅灰圈',
    '观察窗下出现一圈灰。{{person}}的档案写着{{trait}}，此刻正请{{other}}对照昨天的门封照片。{{scarce}}的储备经不起反复返工。', [
      answer('clean', '擦洗门封，逐段登记渗漏', '减轻粉尘，也会占用净水。', [], later('sealWashed',
        { kind: 'resources', delta: { water: -2 } }, w('falloutIntensity', -4))),
      answer('defer', '减少开门，等灰势减弱再复查', '能节省用水，渗入的灰可能多留一阵。', [w('falloutIntensity', 3)]),
    ]),
  bunkCreak: daily('crew', '上铺的响声',
    '上铺在换班时总会响。{{person}}（{{trait}}）说{{other}}已经好几夜没睡稳，还指出仓储板上的{{scarce}}几乎没有周转余地。', [
      answer('brace', '用废木加固床架', '睡眠可能改善，修理会占一些材料。', [], later('bunkBraced',
        { kind: 'resources', delta: { materials: -1 } }, crew(3))),
      answer('swap', '先交换床位，让浅眠者远离过道', '能先照顾睡不着的人。', [], later('bunksSwapped', w('bunkerGloom', -3))),
    ], [{ kind: 'room', room: 'quarters' }]),
  mildewLedger: daily('supplies', '仓库账角发霉',
    '{{person}}贴着“{{trait}}”的旧档案标签从柜里找出干燥单。{{other}}发现账页卷边，最紧要的{{scarce}}却还在潮墙边。', [
      answer('move', '腾空靠墙的货架，分批登记', '会占用过道，但能保护余货。', [w('bunkerGloom', -2)],
        later('dryLedger', { kind: 'resources', delta: { scrap: 2 } })),
      answer('cover', '暂时把货物遮盖并复查湿度', '眼下更省力，潮气可能还在里面。', [w('groundwaterContamination', 2)]),
    ], [{ kind: 'room', room: 'pantry' }]),
  fuelSediment: daily('utilities', '油桶底的沉渣',
    '{{person}}（{{trait}}）透过灯光看见油样里有一层沉渣。{{other}}提醒，领料簿里{{scarce}}已列在紧缺栏。', [
      answer('settle', '把可疑油桶沉置一旁，先用清桶', '能保护机组，也会少一部分可用油。', [], later('sedimentSeparated',
        { kind: 'resources', delta: { diesel: -2 } }, w('bunkerGloom', -2))),
      answer('mark', '标出油桶批号，留待停机检查', '不耽误眼下的值班，设备还需有人看着。', [w('bunkerGloom', 3)]),
    ], [{ kind: 'room', room: 'generator' }]),
  fuseLabel: daily('utilities', '熔断器盒的字迹',
    '一张旧标签把两路线路写反了。{{person}}的档案列着{{trait}}，{{other}}拿来核对表，两人看到领料栏里还缺{{scarce}}。', [
      answer('relabel', '逐路核对并更换标签', '短暂停机能减少以后误操作。', [], later('fusesLabeled', w('bunkerGloom', -4), morale(3))),
      answer('copy', '先把疑点写进交接簿', '不影响当前用电，风险需要下班再查。', [w('bunkerGloom', 2)]),
    ], [{ kind: 'day', max: 38 }]),
  thinSoup: daily('supplies', '汤面看得见锅底',
    '{{person}}（{{trait}}）提着锅盖等{{other}}清点配给。表上{{scarce}}标得最紧，锅边围着的人说话都比平日小声。', [
      answer('explain', '公开库存，请大家按需登记', '人们能明白缺口，也得接受节制。', [], later('thinSoupLedger', crew(3))),
      answer('hold', '暂留一批配给给伤病值班员', '优先照料会引起一些议论。', [w('bunkerGloom', 2)], later('wardRations', morale(2))),
    ], [{ kind: 'population', min: 2, max: 8 }, { kind: 'resource', resource: 'food', max: 38 }]),
  iceLatch: daily('weather', '外侧插销结冰',
    '{{person}}（{{trait}}）把冻硬的手套塞进袖口。{{other}}指着发白的插销说，如果动用现场备用品，就更难应付{{scarce}}短缺。', [
      answer('warm', '分段解冻并检查门封', '花些物资，能恢复门岗的把握。', [], later('latchThawed',
        { kind: 'resources', delta: { scrap: -1 } }, w('falloutIntensity', -2))),
      answer('wait', '保持外门闭合，等白天复测', '能减轻暴露，日常工作会延后。', [w('externalHeat', -3), w('bunkerGloom', 2)]),
    ], [{ kind: 'weather', is: 'deepFreeze' }]),
  lampLedger: daily('crew', '不熄灯的夜班桌',
    '档案里的{{person}}有{{trait}}这一面。{{other}}发现同一张桌的灯连续几晚没关，灯下压着{{scarce}}的领用申请。', [
      answer('rotate', '安排换班并留下值夜灯', '能让疲惫的人歇一会儿。', [],
        later('nightDeskRelief', { kind: 'vital', target: 'person', vital: 'stamina', delta: 7 })),
      answer('dim', '移走主灯，改用小台灯', '照明更安静，抄写要慢一点。', [w('bunkerGloom', -2)]),
    ]),
  fanBelt: daily('utilities', '排风扇皮带打滑',
    '{{person}}（{{trait}}）把{{other}}叫到风柜旁。两人听见短促的尖响，维护簿里{{scarce}}已经划在紧缺栏。', [
      answer('inspect', '停扇检修并安排临时轮值', '短时闷热，能减轻设备负担。', [], later('fanServiced',
        { kind: 'resources', delta: { scrap: -2 } }, w('bunkerGloom', -4))),
      answer('switch', '轮换启用风柜，继续观察', '风量可维持，故障还没查清。', [w('falloutIntensity', 3)]),
    ], [{ kind: 'room', room: 'filter' }]),
  pressureNeedle: daily('utilities', '抖动的压力表',
    '{{person}}（{{trait}}）用手抄了几轮读数。{{other}}发现波动和{{scarce}}报表的忙碌时段重合，怀疑支路用量失衡。', [
      answer('stagger', '错开用水时间并复测支路', '会改变作息，能减少水压波动。', [],
        later('pressureLogged', w('groundwaterContamination', -4))),
      answer('gauge', '换一块旧表，再比对一次', '需要拆借零件，数值可能更可信。', [],
        later('gaugeExchanged', { kind: 'resources', delta: { scrap: -1 } }, morale(2))),
    ], [{ kind: 'room', room: 'cistern' }]),
  paperMap: daily('signal', '纸图上的新印泥',
    '{{person}}（{{trait}}）从旧图册边缘找出{{other}}刚画的地表观察点。旁边有人用铅笔写了“{{scarce}}”，只是道路状况没人复核。', [
      answer('verify', '按不同来源给路况分级', '能攒下较可信的观察。', [], later('mapCrossChecked', w('scavengerTrust', 4))),
      answer('archive', '把未复核的纸图另存一册', '能防止把猜测当成情报。', [w('externalHeat', -2)]),
    ], [{ kind: 'day', min: 4 }]),
  nightCough: daily('crew', '夜咳记在床尾',
    '值夜本上出现{{person}}的签名和“{{trait}}”旁注。{{other}}反复咳醒，床尾压着要去仓库领{{scarce}}的单子。', [
      answer('rest', '替咳嗽的人调换值守位置', '能减轻一些负担，暂时打乱班表。', [],
        later('coughShiftChanged', { kind: 'vital', target: 'other', vital: 'stamina', delta: 6 }, w('bunkerGloom', -3))),
      answer('observe', '记录症状变化，优先保持安静', '需要持续观察，病因还不能下结论。', [w('bunkerGloom', -1)]),
    ], [{ kind: 'population', min: 2 }, { kind: 'room', room: 'infirmary' }]),
  chalkDepth: daily('weather', '竖井里擦掉的粉笔线',
    '返潮吞掉了竖井上的一段标记。{{person}}平时有{{trait}}这一面，今天请{{other}}补画从值班层到{{scarce}}存放点的路线。', [
      answer('paint', '换成耐潮的路标并核对竖井图', '要花一些时间，交接会清楚些。', [],
        later('shaftSigns', w('bunkerGloom', -4), morale(2))),
      answer('walk', '让两人结伴走一遍路线', '人能记住转角，但标志仍需补。', [w('bunkerGloom', -2)]),
    ], [{ kind: 'depth', min: 6 }]),
  batteryAcid: daily('utilities', '蓄电池架的白霜',
    '{{person}}（{{trait}}）发现铅酸电池架上析出白霜。{{other}}暂停搬货，担心连最紧缺的{{scarce}}都放在同一排柜里。', [
      answer('isolate', '隔开那组电池，安排维护', '备用电力会受影响，柜区更安全。', [], later('batteryRackChecked', w('bunkerGloom', -5))),
      answer('inspect', '封住近旁货架，先拍照比对', '物资能暂时留在原处，问题仍待确认。', [w('bunkerGloom', 2)]),
    ], [{ kind: 'room', room: 'battery' }]),
  seedEnvelope: daily('supplies', '旧信封里的发芽记录',
    '{{person}}（{{trait}}）拆开记录袋，只找到一张记录得很仔细的旧育苗表。{{other}}翻出{{scarce}}的库存签，想确认还能不能照旧计划行事。', [
      answer('copy', '抄下适合现有设备的记录', '计划会更稳妥，收成仍需时间。', [], later('seedNotesCopied', w('bunkerGloom', -4), crew(2))),
      answer('return', '把原件封存，等育苗条件齐备', '能保存资料，眼下缺口依旧。', [flag('seedNotesArchived')]),
    ], [{ kind: 'day', min: 6 }]),
  wireAntenna: daily('signal', '接收机里的空白',
    '转动刻度盘时，{{person}}只听见窄窄的杂音。履历写着{{trait}}的值班员请{{other}}记下频段，又把等待消息的{{scarce}}领用签折回口袋。', [
      answer('receive', '停在原频段，只监听值班报时', '保持安静，可能听见新的路况。', [], later('listeningWindow', w('scavengerTrust', 2))),
      answer('beacon', '用民防呼号请求路况复报', '或许增加线索，也容易引人注意。', [w('externalHeat', 6), w('radioAwareness', 2)]),
    ], [{ kind: 'any', of: [{ kind: 'room', room: 'radio' }, { kind: 'day', min: 12 }] }]),
} satisfies Partial<Record<EventId, EventDefinition>>
