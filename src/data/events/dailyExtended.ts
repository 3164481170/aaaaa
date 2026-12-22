import type { EventChoice, EventCondition, EventDefinition, EventEffect, EventId } from '../../types/events'
import { answer, influence as w, remember as flag } from './definitions'

type Family = Extract<EventDefinition, { kind: 'daily' }>['family']
const tuning: Record<Family, { cooldownDays: number; baseWeight: number; repeatWeightMultiplier: number }> = {
  crew: { cooldownDays: 38, baseWeight: 9, repeatWeightMultiplier: .45 },
  utilities: { cooldownDays: 36, baseWeight: 10, repeatWeightMultiplier: .44 },
  weather: { cooldownDays: 38, baseWeight: 8, repeatWeightMultiplier: .48 },
  supplies: { cooldownDays: 37, baseWeight: 9, repeatWeightMultiplier: .46 },
  signal: { cooldownDays: 40, baseWeight: 8, repeatWeightMultiplier: .45 },
}

function daily(family: Family, title: string, description: string, choices: readonly EventChoice[],
  conditions: readonly EventCondition[] = []): EventDefinition {
  return { kind: 'daily', family, title, description, choices,
    conditions: [{ kind: 'day', min: 2 }, { kind: 'population', min: 1 }, ...conditions], ...tuning[family] }
}

function later(flagName: string, ...effects: EventEffect[]) {
  return [{ flag: flagName, after: [1, 3] as const, effects }]
}

const morale = (delta: number): EventEffect => ({ kind: 'vital', target: 'person', vital: 'morale', delta })
const crew = (delta: number): EventEffect => ({ kind: 'vital', target: 'crew', vital: 'morale', delta })
const stamina = (delta: number): EventEffect => ({ kind: 'vital', target: 'person', vital: 'stamina', delta })

// 30 个新增参数化动态日常模板（配合原有 20 个，共 50 个，覆盖第 1~150+ 天全生命周期）
export const extendedDailyEvents = {
  handCrank: daily('utilities', '手摇应急充电机',
    '{{person}}（{{trait}}）从旧库箱翻出一台民防手摇发电机。{{other}}盯着紧缺的{{scarce}}账本，琢磨要不要在值班间隙靠人力补一点照明电。', [
      answer('crank', '安排轮班间隙手摇补电，不占用休息', '能稍微减轻机组负担，人会累一点。', [],
        later('handCrankUsed', stamina(-4), w('bunkerGloom', -3))),
      answer('store', '上油保养后收进应急箱备用', '眼下没变化，真断电时多一层保底。', [flag('handCrankReady'), morale(2)]),
    ], [{ kind: 'day', max: 35 }]),

  canDent: daily('supplies', '鼓包的旧铁罐',
    '清点角落货架时，{{person}}（{{trait}}）挑出两只微微鼓包的旧肉罐。{{other}}叹了口气，说表上{{scarce}}已经够紧了，舍不得直接扔。', [
      answer('discard', '按卫生守则全部报废深埋', '少了一点口粮，能避免食物中毒。', [],
        later('badCanDiscarded', { kind: 'resources', delta: { food: -2 } }, w('bunkerGloom', -2))),
      answer('inspect', '由医务员开罐闻验后再决定', '或许能抢回一罐，也带着一定风险。', [w('crewStress', 2)],
        later('badCanChecked', { kind: 'vital', target: 'other', vital: 'health', delta: -3 })),
    ], [{ kind: 'day', max: 45 }]),

  wickTrim: daily('utilities', '修剪煤油灯芯',
    '主照明偏暗的角落点着两盏老式马灯。{{person}}（{{trait}}）发现灯芯结焦冒黑烟，{{other}}提醒账上{{scarce}}吃紧，别把灯罩熏裂。', [
      answer('trim', '熄灯剪芯并擦净玻璃罩', '屋里会暗几分钟，之后光亮更稳。', [],
        later('wickTrimmed', w('bunkerGloom', -3), morale(2))),
      answer('lower', '调小灯焰先凑合过夜', '省油省事，但值班室更显得压抑。', [w('bunkerGloom', 3)]),
    ], [{ kind: 'day', max: 40 }]),

  maskStrap: daily('weather', '防毒面具松弛的橡筋',
    '核对门岗装备时，{{person}}（{{trait}}）拉了拉面具头带，老化的橡胶发出细微裂响。{{other}}说备件箱里连{{scarce}}都捉襟见肘。', [
      answer('stitch', '剪旧帆布带缝补加固', '费点手工，面具气密还能稳住一阵。', [],
        later('maskPatched', { kind: 'resources', delta: { scrap: -1 } }, w('falloutIntensity', -2))),
      answer('tag', '挂上“仅限站内备用”标签', '免得出勤掉链子，可用装备少了一套。', [w('bunkerGloom', 2)]),
    ], [{ kind: 'day', min: 3, max: 60 }]),

  icicleGate: daily('weather', '观察口垂下的冰棱',
    '寒潮把潜望镜外框冻出一排粗冰棱。{{person}}（{{trait}}）请{{other}}拿木棍敲冰，又担心震动惊动外围，且站里{{scarce}}容不得额外消耗。', [
      answer('clear', '趁风声大时轻敲清冰，恢复视野', '视野清楚了，手上冻得发僵。', [],
        later('icicleCleared', stamina(-4), w('externalHeat', -2))),
      answer('leave', '暂不敲冰，改用侧向观察缝', '更安静，但外围死角会变大。', [w('warlordAttention', 2)]),
    ], [{ kind: 'weather', is: 'deepFreeze' }]),

  shiftBoard: daily('crew', '被擦花的值班黑板',
    '排班黑板上的粉笔字被袖口蹭糊了两行。{{person}}（{{trait}}）和{{other}}争执到底是谁忘了登记{{scarce}}的领用班次。', [
      answer('rewrite', '重划表格并加挂值班木牌', '交接更清楚，能少些无谓口角。', [],
        later('boardFixed', crew(3), w('bunkerGloom', -3))),
      answer('oral', '以后换班改为口头复述确认', '省了抄写，忙起来仍容易漏记。', [w('crewStress', 2)]),
    ], [{ kind: 'day', min: 3, max: 55 }]),

  latheBit: daily('utilities', '车床崩口的白钢刀',
    '工坊里一声脆响，车刀刃口崩了个小豁。{{person}}（{{trait}}）请{{other}}帮忙找砂轮重磨，一边念叨着{{scarce}}紧缺、坏一件少一件。', [
      answer('grind', '停机仔细重磨并校对中心高', '耽误半班进度，加工精度能保住。', [],
        later('latheGround', { kind: 'resources', delta: { scrap: -1 } }, morale(3))),
      answer('swap', '换上备用的钝刀凑合加工粗件', '不耽误进度，成品毛刺会多一些。', [w('bunkerGloom', 2)]),
    ], [{ kind: 'room', room: 'workshop' }]),

  hydroSalt: daily('supplies', '育苗槽里的白碱',
    '水培架边缘析出一层薄薄的白色盐碱。{{person}}（{{trait}}）拉着{{other}}比对水质记录，担心再耗净水冲洗会拖累本就紧张的{{scarce}}。', [
      answer('flush', '用净水彻底冲洗管路与岩棉', '耗一点水，能保住这一茬菜苗长势。', [],
        later('hydroFlushed', { kind: 'resources', delta: { water: -3, food: 2 } }, w('bunkerGloom', -3))),
      answer('scrape', '只人工刮除表面结晶，继续观察', '省下净水，菜叶边缘可能发黄。', [w('groundwaterContamination', 2)]),
    ], [{ kind: 'room', room: 'greenhouse' }]),

  frostAntenna: daily('signal', '冻住的短波振子',
    '地表湿冷气流把天线振子裹了一层冰壳，底噪陡增。{{person}}（{{trait}}）和{{other}}商量要不要冒冷去检修，顺便看一眼{{scarce}}的库存签。', [
      answer('deice', '短时出舱除冰并涂抹防冻脂', '能恢复清晰收听，外勤人手会受寒。', [],
        later('antennaDeiced', stamina(-5), w('radioAwareness', 2), w('scavengerTrust', 3))),
      answer('narrow', '收缩接收频宽，只抄强台信号', '稳妥安全，弱信号可能会漏掉。', [w('externalHeat', -2)]),
    ], [{ kind: 'room', room: 'radio' }]),

  hingeGrease: daily('utilities', '防爆门铰链异响',
    '启闭内门时，沉重的钢铰链发出刺耳干磨声。{{person}}（{{trait}}）提醒{{other}}该补机油了，尽管领料板上{{scarce}}正标着红线。', [
      answer('grease', '拆一点柴油拌废脂润滑铰链', '门体顺滑安静，省得以后卡死。', [],
        later('hingeOiled', { kind: 'resources', delta: { diesel: -1 } }, w('bunkerGloom', -2))),
      answer('defer', '记入下周检修单，先放慢开关门速度', '暂不耗油，刺耳的铁声仍让人心烦。', [w('bunkerGloom', 3)]),
    ], [{ kind: 'room', room: 'blastDoor' }]),

  bootSole: daily('crew', '开胶的外勤胶靴',
    '一双防滑靴的鞋底张开了口子。{{person}}（{{trait}}）拿着铁丝和旧轮胎皮找{{other}}帮忙修补，两人顺带说起{{scarce}}快见底的事。', [
      answer('repair', '用铁丝穿孔缝死，垫上厚鞋垫', '穿起来硬一点，但能顶过几十里冻土。', [],
        later('bootsFixed', { kind: 'resources', delta: { scrap: -1 } }, morale(3))),
      answer('share', '先与站内值班员互换完好的靴子', '救急最快，尺码未必完全合脚。', [w('bunkerGloom', -1)]),
    ], [{ kind: 'day', min: 8 }]),

  shaftBulb: daily('utilities', '深井潮湿的防爆灯罩',
    '竖井中段的防爆玻璃罩里积了一指深的水珠，灯光忽明忽暗。{{person}}（{{trait}}）叫住{{other}}，提醒再漏电可赔不起紧缺的{{scarce}}。', [
      answer('seal', '断电擦干并重缠防水胶布', '井道短时摸黑，能消除漏电隐患。', [],
        later('shaftLampSealed', w('bunkerGloom', -4), morale(2))),
      answer('bypass', '先摘掉这盏灯泡，靠上下两层借光', '安全省事，竖井中间会暗一截。', [w('bunkerGloom', 3)]),
    ], [{ kind: 'depth', min: 8 }]),

  sumpChannel: daily('utilities', '巷道拐角的导水沟',
    '深层巷道拐角积起一滩泥水，踩过去直打滑。{{person}}（{{trait}}）建议凿条浅沟引去集水井，{{other}}则担心耽误筹措{{scarce}}。', [
      answer('chisel', '抽半班人力凿出排水浅槽', '巷道干爽许多，体力会有些消耗。', [],
        later('sumpDug', stamina(-5), w('groundwaterContamination', -3), w('bunkerGloom', -3))),
      answer('plank', '先铺两块旧木板垫脚通行', '立竿见影，积水还在缓慢渗扩。', [w('groundwaterContamination', 2)]),
    ], [{ kind: 'depth', min: 12 }]),

  rationScale: daily('supplies', '偏了半格的台秤',
    '配给台秤的指针回不到零位。{{person}}（{{trait}}）发现近三天每份口粮都差了一点点，{{other}}担心大家联想到紧缺的{{scarce}}而心里发慌。', [
      answer('calibrate', '当众用标准砝码重新校准台秤', '公开透明，能稳住大家对配给的信任。', [],
        later('scaleCalibrated', crew(4), w('bunkerGloom', -4))),
      answer('quiet', '趁夜班悄悄调准，不再声张', '免得引发多余议论，但细心人还是会察觉。', [w('bunkerGloom', 1)]),
    ], [{ kind: 'population', min: 4 }]),

  oldPhoto: daily('crew', '夹在手册里的旧合影',
    '翻检修手册时掉出一张核战前的工厂合影。{{person}}（{{trait}}）指着照片里尚在运转的烟囱，和{{other}}聊起往事，连{{scarce}}的愁绪都淡了半分。', [
      answer('pin', '把合影贴在食堂公告栏角上', '有人会多看两眼，想起为何要坚持下去。', [],
        later('photoPinned', crew(4), w('bunkerGloom', -5))),
      answer('return', '仔细夹回手册原页，留作私人念想', '安静克制，不影响当班节奏。', [morale(3)]),
    ], [{ kind: 'day', min: 12 }]),

  acidRoof: daily('weather', '地面集水斗的锈斑',
    '酸雨把顶层集水斗焊缝咬出一溜暗红锈迹。{{person}}（{{trait}}）喊{{other}}来查滤网，说要是再漏进酸水，连{{scarce}}都救不了水质。', [
      answer('patch', '用废铅皮与沥青膏紧急封补', '耗一点材料，能保住集水系不被酸蚀。', [],
        later('roofPatched', { kind: 'resources', delta: { scrap: -2 } }, w('groundwaterContamination', -5))),
      answer('shut', '暂时关闭地表集水阀，改吃地下储水', '水质安全，但今日进水会明显变少。', [w('groundwaterContamination', -2), { kind: 'resources', delta: { water: -2 } }]),
    ], [{ kind: 'weather', is: 'acidRain' }]),

  ashDrift: daily('weather', '排风百叶上的厚灰',
    '沉降灰在进气百叶上堆起厚厚一层。{{person}}（{{trait}}）敲了敲压差表，请{{other}}准备替换滤材，眼睛却瞟着见底的{{scarce}}。', [
      answer('brush', '停风半小时彻底扫灰拍尘', '站内短暂闷热，能帮滤芯多撑一阵。', [],
        later('ashBrushed', w('falloutIntensity', -5), stamina(-3))),
      answer('boost', '提高风机转速硬顶过去', '风量不断，但滤网和电耗压力更大。', [w('falloutIntensity', 3), { kind: 'resources', delta: { diesel: -1 } }]),
    ], [{ kind: 'weather', is: 'fallout' }]),

  cipherNote: daily('signal', '抄报纸背面的旧呼号',
    '整理废纸时，{{person}}（{{trait}}）在背面发现一组前任值班员写下的民间换物暗号。{{other}}说若能对上线，也许能缓解{{scarce}}的燃眉之急。', [
      answer('log', '登记进情报册，留待商队经过时核实', '稳扎稳打，逐步积累地表人脉。', [],
        later('cipherLogged', w('scavengerTrust', 5))),
      answer('broadcast', '低功率试呼一次看看有没有回音', '也许有惊喜，也可能被旁听者记下。', [w('externalHeat', 5), w('radioAwareness', 3)]),
    ], [{ kind: 'day', min: 18 }]),

  tirePatch: daily('supplies', '矿车轮缘的磨痕',
    '{{person}}（{{trait}}）检查手推车和矿车轮轴时，发现轴承已经缺油发涩。{{other}}翻了翻维修箱，感叹现在最缺的就是{{scarce}}和备件。', [
      answer('refit', '拆旧设备上的钢珠重新装复', '花点废料，运输效率又能提上来。', [],
        later('wheelRefit', { kind: 'resources', delta: { scrap: -2 } }, w('bunkerGloom', -3), morale(2))),
      answer('limit', '给单车限重，少拉快跑先撑着', '不花材料，搬运趟数要多几轮。', [stamina(-3)]),
    ], [{ kind: 'day', min: 22 }]),

  cableFray: daily('utilities', '货梯钢缆的毛刺',
    '巡检竖井时，{{person}}（{{trait}}）隔着手套摸到主曳引钢缆起了一小股断丝。{{other}}脸色一紧，说这时候要是货梯停摆，{{scarce}}都运不上来。', [
      answer('splice', '停梯两小时重编钢缆并刷防腐脂', '短时影响垂直运力，能保住长久安全。', [],
        later('cableSpliced', { kind: 'resources', delta: { scrap: -3 } }, crew(3), w('bunkerGloom', -4))),
      answer('slow', '降低货梯运行速度并每日目视复核', '运输不断档，但隐患仍需时刻盯着。', [w('crewStress', 4)]),
    ], [{ kind: 'depth', min: 18 }]),

  sleeperRot: daily('utilities', '窄轨巷道松动的枕木',
    '深层矿轨有两根木枕被潮气泡软，铁轨略微外扩。{{person}}（{{trait}}）喊来{{other}}拿撬棍比划，嘴里还惦记着紧俏的{{scarce}}。', [
      answer('replace', '换上新料枕木并重新钉紧道钉', '耗一点建材，矿车跑起来稳当得多。', [],
        later('sleeperReplaced', { kind: 'resources', delta: { materials: -2 } }, w('bunkerGloom', -3))),
      answer('wedge', '先用铁片和木楔临时塞紧轨距', '省下整料，过几天还得再查一遍。', [w('crewStress', 2)]),
    ], [{ kind: 'depth', min: 20 }]),

  newcomerBunk: daily('crew', '新转移户的铺位登记',
    '随着站内人口增多，{{person}}（{{trait}}）正帮新来的民防转移户核对铺位与口粮卡。{{other}}低声提醒，大家都在看{{scarce}}够不够分。', [
      answer('welcome', '召开简短入站说明会，老带新结对', '能迅速消除陌生感，全站更齐心。', [],
        later('newcomersSettled', crew(4), w('bunkerGloom', -5))),
      answer('assign', '直接按工种编入班组，边干边熟', '最快投入生产，融入节奏会慢一点。', [w('crewStress', 2)]),
    ], [{ kind: 'population', min: 10 }]),

  sectorHandover: daily('crew', '跨工段交接的工牌',
    '深浅两个工段交班时，一块铁皮工牌掉进了排水栅。{{person}}（{{trait}}）和{{other}}核对人数后虚惊一场，却发现各层对{{scarce}}的申领口径不太一致。', [
      answer('unify', '统一各工段领料凭条与挂牌制度', '管理更清晰，能减少重复领用。', [],
        later('sectorUnified', w('bunkerGloom', -4), { kind: 'resources', delta: { materials: 2 } })),
      answer('delegate', '交给工段长自行协调，总站只看日报', '省去琐碎审批，细节可能略有偏差。', [w('crewStress', -2)]),
    ], [{ kind: 'population', min: 14 }]),

  geoScale: daily('utilities', '换热管内壁的水垢',
    '深层高温区送来的冷却水结出一层硬垢，热交换效率略降。{{person}}（{{trait}}）与{{other}}拆开法兰盘查看，感叹连清洗都要省着用{{scarce}}。', [
      answer('descale', '停机刮垢并用醋酸液冲洗管壁', '费些人工与净水，机组能恢复满功率。', [],
        later('geoDescaled', { kind: 'resources', delta: { water: -3 } }, w('bunkerGloom', -4))),
      answer('flush', '加大排污阀频次，先冲掉浮渣', '不停机也能凑合，长远仍要彻底除垢。', [w('groundwaterContamination', 2)]),
    ], [{ kind: 'depth', min: 28 }]),

  coldVaultAudit: daily('supplies', '深层冷库底层的旧封条',
    '清理最底层货架时，{{person}}（{{trait}}）发现两箱贴着早年民防铅封的备件盒。{{other}}核对总账后确认这批货从未入册，正好补上{{scarce}}周转的压力。', [
      answer('catalog', '开箱清点并正式登记入站内总账', '能收获一批实打实的备用料件。', [],
        later('vaultCataloged', { kind: 'resources', delta: { scrap: 4, dressings: 1 } }, morale(3))),
      answer('reserve', '保持铅封完好，转入战备应急专架', '留作绝境保底，大家心里更踏实。', [flag('vaultReserved'), w('bunkerGloom', -4)]),
    ], [{ kind: 'day', min: 35 }]),

  timeSignal: daily('signal', '远方短波站的整点校准',
    '深夜的杂音里忽然钻出六声清脆的整点报时。{{person}}（{{trait}}）赶紧调准值班挂钟，{{other}}听着远方的电波，忽然觉得{{scarce}}的难关也能熬过去。', [
      answer('sync', '按报时校准全站时钟并记入电台日志', '全站作息更整齐，人心也安稳不少。', [],
        later('clockSynced', crew(3), w('bunkerGloom', -5))),
      answer('trace', '测算信号方位并标在区域频谱图上', '能多掌握一份远方站点分布线索。', [w('radioAwareness', 3), w('scavengerTrust', 2)]),
    ], [{ kind: 'day', min: 40 }]),

  airBalance: daily('utilities', '深浅层风压倒灌',
    '深层掘进越来越远，回风井在换班时出现轻微倒灌，把机房的柴油味带进了居住层。{{person}}（{{trait}}）请{{other}}调整风门挡板，同时盯紧{{scarce}}的消耗。', [
      answer('rebalance', '逐层调节风门开度并重测风速', '需要跑几趟竖井，空气质量会明显改善。', [],
        later('airBalanced', stamina(-4), w('bunkerGloom', -5), w('falloutIntensity', -3))),
      answer('curtain', '在居住区入口加挂厚帆布门帘', '动手快、成本低，只能缓解表层气味。', [w('bunkerGloom', -1)]),
    ], [{ kind: 'depth', min: 24 }]),

  paBroadcast: daily('crew', '站内有线广播的杂音',
    '地下大城越建越广，各层靠铁皮喇叭传达通知，但线路接头氧化后滋滋作响。{{person}}（{{trait}}）问{{other}}要不要顺便开一段晚间十点的小广播，帮大家缓和紧盯着{{scarce}}的焦虑。', [
      answer('evening', '修好接头，每晚睡前播报站内简讯与天气', '听着熟悉的声音，大家在深地也不那么孤单。', [],
        later('paEvening', { kind: 'resources', delta: { scrap: -1 } }, crew(5), w('bunkerGloom', -6))),
      answer('alertOnly', '只修通线路，保留给紧急警报与排班调度', '严肃利落，避免多余耗电。', [w('crewStress', -2)]),
    ], [{ kind: 'population', min: 18 }]),

  apprenticeDrill: daily('crew', '老技工带新人的排障演练',
    '{{person}}（{{trait}}）把刚入站的新手叫到配电箱前，手把手教他们看电流表与手动切闸。{{other}}在旁记着考勤，提醒演练别误伤紧缺的{{scarce}}备件。', [
      answer('support', '批准使用旧拆机件开展半天实操演练', '耗一点废料，全站的技术底子更厚实。', [],
        later('drillDone', { kind: 'resources', delta: { scrap: -2 } }, crew(4), w('crewStress', -4))),
      answer('theory', '改为口头讲解图纸，不拆动实物设备', '零损耗，新人上手会慢一些。', [morale(2)]),
    ], [{ kind: 'population', min: 12 }]),

  hundredthLedger: daily('crew', '翻满一册的百日值班簿',
    '厚厚的牛皮纸值班簿翻到了最后一页。{{person}}（{{trait}}）拿来新本子准备续写，和{{other}}看着满页关于{{scarce}}、深井与风雪的字迹，一时感慨万千。', [
      answer('feast', '从食堂加煮一锅热汤，纪念百日坚守', '会多用一点口粮，全站上下士气大振。', [],
        later('hundredthToast', { kind: 'resources', delta: { food: -4, water: -3 } }, crew(8), w('bunkerGloom', -10))),
      answer('archive', '把旧簿郑重封存进编年史柜，照常换班', '克制而笃定，日子还要一步步往下走。', [crew(4), w('bunkerGloom', -6)]),
    ], [{ kind: 'day', min: 75 }]),
} satisfies Partial<Record<EventId, EventDefinition>>
