import type { EventDefinition, EventId } from '../../types/events'
import { answer, follow, influence as w, remember as flag, story } from './definitions'

export const extendedStories = {
  // 第 5 条跨天事件链：民防地下档案库（中期 14~36 天）
  archiveCipher: story('archives', 1, {
    title: '夹墙里的民防暗号本',
    description: '检修旧配电柜背面时，{{person}}撬出一只铅皮密封盒。里面是发黄的分区民防暗语表，页边手写了附近三处备用粮库和无线电中继点的缩写。{{other}}提醒，这些编号在震后可能已被北坡巡队盯上。',
    conditions: [{ kind: 'day', min: 14, max: 36 }, { kind: 'population', min: 2 }],
    choices: [
      answer('decode', '组织夜班核对暗语表与旧地图', '耗费一些精力，或许能拼出有用的老据点。',
        [flag('archiveDecoded'), w('radioAwareness', 4), w('bunkerGloom', -3)],
        [follow('archiveMap', 'archiveTrail', [], [8, 12])]),
      answer('seal', '拍照留底后把原件重新封存', '更稳妥，但线索会进展缓慢。',
        [w('externalHeat', -3)],
        [follow('archiveMap', 'archiveTrail', [], [9, 13])]),
    ],
  }),
  archiveMap: story('archives', 2, {
    title: '残缺的三站联防图',
    description: '暗语表对应出一条沿旧铁路路基延伸的民防管廊。纸页被潮气浸去半角，只剩下一个“11 号备用站”的代号和半截频率表。{{person}}问要不要按旧频表试探监听。',
    variants: [{ when: [{ kind: 'flag', flag: 'archiveDecoded' }], title: '对上编号的旧频表',
      description: '夜班把暗语和旧路网图拼上了。11 号备用站离此地不远，但最后一次留档日期停在核爆前夜。{{other}}在图边标出几处可能塌方的竖井口。' }],
    choices: [
      answer('monitor', '按旧频表静默守听三夜', '不会暴露位置，值守人员会更疲惫。',
        [flag('archiveMonitored'), w('scavengerTrust', 4)],
        [follow('archiveCheck', 'archiveEcho', [{ kind: 'vital', target: 'person', vital: 'stamina', delta: -6 }], [9, 12])]),
      answer('inquire', '托熟悉的拾荒者顺路打听 11 号站', '消息来得更快，也可能走漏风声。',
        [w('externalHeat', 7), w('scavengerTrust', 6)],
        [follow('archiveCheck', 'archiveEcho', [w('warlordAttention', 5)], [8, 11])]),
    ],
  }),
  archiveCheck: story('archives', 3, {
    title: '11 号站的空铭牌',
    description: '传回的消息令人沉默：11 号备用站的主门早已坍塌，门框上只留着当年施工队撤离时钉下的铁牌，标明剩余器材已转运至道班库与泵站附库。与此同时，北坡方向有人在收购民防暗语本。',
    variants: [{ when: [{ kind: 'world', variable: 'warlordAttention', min: 28 }], title: '盯着旧编号的眼线',
      description: '拾荒者低声转告，北坡巡队正在盘查所有带民防编号的铁箱。11 号站虽然塌了，但暗语本上的器材清册依然招人眼红。{{person}}建议立刻定夺。' }],
    choices: [
      answer('burn', '誊抄器材目录，焚毁原暗号本', '断掉被追查的凭证，也放弃与旧网对暗号的可能。',
        [flag('archiveBurned'), w('warlordAttention', -8), w('externalHeat', -6)],
        [follow('archiveLegacy', 'archiveClosed', [], [8, 12])]),
      answer('preserve', '把暗号本锁入站长柜，仅内部调阅', '保留完整民防档案，仍需提防外围风声。',
        [flag('archiveKept'), w('bunkerGloom', -5), w('warlordAttention', 5)],
        [follow('archiveLegacy', 'archiveClosed', [], [9, 12])]),
    ],
  }),
  archiveLegacy: story('archives', 4, {
    title: '旧民防清册归档',
    description: '整理完最后一批誊抄件后，{{person}}把 07 号站的编号写在了原 11 号站清册的接续页上。清册附页记录了几处旧管道备件的存放规律，能帮站里少走弯路。',
    variants: [{ when: [{ kind: 'flag', flag: 'archiveKept' }], title: '接续下来的民防编号',
      description: '完整封存的暗语本被放进了值班室铁柜。{{other}}说，哪怕整条旧网只剩 07 号站还亮着灯，这份台账也该有人记下去。' }],
    choices: [
      answer('apply', '按清册规范整理站内备件库', '能挽回一批旧料，顺便理顺台账。',
        [{ kind: 'resources', delta: { scrap: 6, precisionParts: 1 } }, w('bunkerGloom', -6)]),
      answer('share', '把无敏的避险路线抄给过路拾荒者', '地表的口碑会更稳，站里也会多几双报信的眼睛。',
        [w('scavengerTrust', 10), { kind: 'vital', target: 'crew', vital: 'morale', delta: 3 }]),
    ],
  }),

  // 第 6 条跨天事件链：深层地热与震动（中后期 24~60 天）
  geoTremor: story('geothermal', 1, {
    title: '深层岩壁的闷响',
    description: '凌晨三点，井下传来一声沉闷的岩爆。挂在柱子上的铅垂线轻轻晃了十几秒。{{person}}贴着混凝土墙听了半晌，说震源在更深的断层带，既像岩层卸压，也像地下热水冲开了旧裂缝。',
    conditions: [{ kind: 'day', min: 24, max: 60 }, { kind: 'any', of: [{ kind: 'depth', min: 14 }, { kind: 'day', min: 32 }] }],
    choices: [
      answer('brace', '派人沿深层巷道补打木楔与钢撑', '需要耗费建材，能防止次生掉块。',
        [flag('geoBraced'), { kind: 'resources', delta: { materials: -4 } }, w('bunkerGloom', -3)],
        [follow('geoCore', 'geoMeasured', [], [9, 13])]),
      answer('watch', '只在裂纹处贴石膏条观察位移', '省下眼前用料，但断层动静还摸不准。',
        [w('crewStress', 4)],
        [follow('geoCore', 'geoMeasured', [], [9, 13])]),
    ],
  }),
  geoCore: story('geothermal', 2, {
    title: '发烫的渗水样',
    description: '深层渗出的水带着淡淡硫磺味，桶壁摸上去居然有余温。{{other}}在旧地质勘探简报里查到，这片基岩下方原本有一条未投产的地热试验井。水若串进生活蓄水池，后果很难收拾。',
    variants: [{ when: [{ kind: 'flag', flag: 'geoBraced' }], description: '石膏条没再裂开，但支护缝里渗出温热的矿化水。{{person}}用铁皮槽把水引开，请示下一步怎么处理这条热脉。' }],
    choices: [
      answer('divert', '砌暗沟将热水单独导流排走', '工程量不小，能把净水系彻底隔开。',
        [flag('geoDiverted'), w('groundwaterContamination', -8)],
        [follow('geoBorehole', 'geoSampled', [{ kind: 'resources', delta: { materials: -3 } }], [10, 14])]),
      answer('test', '留用部分温水做设备预热试验', '也许能省些供暖负载，水质风险要自己扛。',
        [flag('geoTested'), w('groundwaterContamination', 6), w('bunkerGloom', -4)],
        [follow('geoBorehole', 'geoSampled', [], [10, 14])]),
    ],
  }),
  geoBorehole: story('geothermal', 3, {
    title: '旧地质队的钻孔日志',
    description: '清理坍塌岩渣时，工班挖出一截封蜡铁筒，里面是二十年前省地质队的钻孔柱状图。图纸标明了裂隙承压上限与安全采热深度，提醒严禁在排风不足时强行扩孔。',
    choices: [
      answer('standard', '把柱状图编入深层施工规程', '后续深挖更有底气，作业节奏会慢一点。',
        [flag('geoStandard'), w('crewStress', -6), w('bunkerGloom', -5)],
        [follow('geoHarness', 'geoSettled', [], [9, 13])]),
      answer('rush', '趁热脉稳定直接回收井口耐压阀门', '能立刻拿到紧缺金属件，井下会闷热一阵。',
        [{ kind: 'resources', delta: { precisionParts: 2, scrap: 5 } }, w('crewStress', 5)],
        [follow('geoHarness', 'geoSettled', [], [9, 13])]),
    ],
  }),
  geoHarness: story('geothermal', 4, {
    title: '深层热脉趋于平缓',
    description: '连续一周未再测得异常位移，井底温水沿着既定沟槽平稳流淌。{{person}}在测绘本上写下“断层进入稳态”，大家在深层值班时终于不用总盯着头顶的钢筋网。',
    choices: [
      answer('record', '建立深层地温常测表，纳入每日交接', '全站士气更稳，深层隐患大幅降低。',
        [w('bunkerGloom', -8), w('groundwaterContamination', -6), { kind: 'vital', target: 'crew', vital: 'morale', delta: 4 }]),
      answer('salvage', '顺手拆回旧钻井遗留的合金套管', '能补充一批扎实建材与废料。',
        [{ kind: 'resources', delta: { materials: 8, scrap: 6 } }, w('bunkerGloom', -3)]),
    ],
  }),

  // 第 7 条跨天事件链：冬线车队与换防（中后期 38~85 天）
  convoyTracks: story('convoy', 1, {
    title: '雪原上的履带压痕',
    description: '门岗潜望镜在西侧坡地捕捉到两道新鲜的宽履带辙印。半小时后，民防公共频道里传来沙哑的呼叫，自称“冬线运输班”，车队一台牵引车断了传动轴，请求在暴雪前借用避风坡停靠一晚。',
    conditions: [{ kind: 'day', min: 38, max: 85 }, { kind: 'population', min: 4 }],
    choices: [
      answer('shelter', '允许他们在门外避风沟停靠，严禁入内', '能结下善缘，也可能被远处哨位看见车灯。',
        [flag('convoyWelcomed'), w('scavengerTrust', 10), w('externalHeat', 8)],
        [follow('convoyHalt', 'convoyContact', [], [10, 14])]),
      answer('refuse', '拒绝停靠，仅通过电台指明旧涵洞位置', '避难所更隐蔽，车队未必领情。',
        [w('externalHeat', -4), w('scavengerTrust', -5)],
        [follow('convoyHalt', 'convoyContact', [], [10, 14])]),
    ],
  }),
  convoyHalt: story('convoy', 2, {
    title: '雪夜递进来的维修单',
    description: '车队押运员徒步走到观察窗前，隔着防爆玻璃举起一张手写清单。他们缺一套车床修磨的销轴和几桶清洁柴油，愿意用随车携带的过滤耗材和医用绷带折抵。',
    variants: [{ when: [{ kind: 'flag', flag: 'convoyWelcomed' }], description: '车队很守规矩，天黑前就熄灭了车灯。领队隔窗递来修车清单，说只要帮他们修好传动销轴，回程时还愿意替 07 号站捎带外围路况。' }],
    choices: [
      answer('repair', '动用站内废料和工时替他们配齐销轴', '会消耗手头材料，对方给出的回礼很实在。',
        [flag('convoyHelped'), { kind: 'resources', delta: { scrap: -6, filters: 2, dressings: 3 } }, w('scavengerTrust', 10)],
        [follow('convoyExchange', 'convoyReturn', [], [11, 15])]),
      answer('barter', '只用少量口粮换取他们多余的滤芯', '交易简单利落，不深交也不结怨。',
        [{ kind: 'resources', delta: { food: -4, filters: 2 } }, w('scavengerTrust', 3)],
        [follow('convoyExchange', 'convoyReturn', [], [11, 15])]),
    ],
  }),
  convoyExchange: story('convoy', 3, {
    title: '冬线车队的回程密报',
    description: '半个月后，熟悉的发动机声在远山响起。冬线车队没有靠近防爆门，只在约定路标下压了一只防水帆布袋：里面有一份北坡巡队最新的换防规律，以及一封询问是否愿意接收两名受伤随车技工的信。',
    choices: [
      answer('treat', '接应伤员在门斗处理伤势，待好转后送返', '消耗药械，能赢得冬线车队死心塌地的信任。',
        [flag('convoyMedic'), { kind: 'resources', delta: { dressings: -2, water: -3 } }, w('scavengerTrust', 12), w('bunkerGloom', -6)],
        [follow('convoyRoute', 'convoyPact', [], [10, 14])]),
      answer('intel', '只收下换防情报，留言说明本站收容已满', '保住站内物资，保持有限度的合作关系。',
        [w('warlordAttention', -7)],
        [follow('convoyRoute', 'convoyPact', [], [10, 14])]),
    ],
  }),
  convoyRoute: story('convoy', 4, {
    title: '雪线上的固定暗号',
    description: '冬线车队在离去前重新刷了西坡的里程碑，并在短波里留下一组每逢月圆夜生效的天气暗号。以后只要路面允许，他们路过时都会在旧道班点留下多余的工业备件。',
    variants: [{ when: [{ kind: 'flag', flag: 'convoyMedic' }], title: '冬线车队的郑重回礼',
      description: '那两名伤愈的技工在雪地里朝潜望镜敬了个礼。他们在门外铁箱里留下了铅板、滤芯和一盒崭新的精密轴承，并承诺替 07 号站守口如瓶。' }],
    choices: [
      answer('accept', '登记冬线补给点，收下留存物资', '长线补给更有保障，站内气氛也为之一振。',
        [{ kind: 'resources', delta: { leadSheets: 2, precisionParts: 2, filters: 2 } }, w('scavengerTrust', 8), w('bunkerGloom', -6)]),
      answer('lowkey', '收下备件，叮嘱对方减少在附近鸣笛停留', '兼顾实惠与隐蔽。',
        [{ kind: 'resources', delta: { precisionParts: 1, scrap: 8 } }, w('externalHeat', -8), w('warlordAttention', -5)]),
    ],
  }),

  // 第 8 条跨天事件链：低温霉变与粮仓保卫（后期 58~115 天）
  grainFrost: story('grain', 1, {
    title: '冷墙后的灰绿菌斑',
    description: '盘点深层储粮架时，{{person}}掀开最底层的油布，发现靠岩壁一侧结了一层细密冷凝水，几袋干粮封口已经泛出灰绿菌斑。人口越聚越多，这批储备一旦连片霉变，整个季度都会吃紧。',
    conditions: [{ kind: 'day', min: 58, max: 115 }, { kind: 'population', min: 6 }],
    choices: [
      answer('quarantine', '立刻隔离受潮批次，全仓倒垛通风', '眼下会损失一部分口粮，能阻止霉菌蔓延。',
        [flag('grainSorted'), { kind: 'resources', delta: { food: -6 } }, w('bunkerGloom', -2)],
        [follow('grainTrace', 'grainChecked', [], [10, 14])]),
      answer('boil', '挑出表层尚可的部分优先烹煮消耗', '尽量不浪费粮食，但有人可能会闹肠胃。',
        [w('crewStress', 5)],
        [follow('grainTrace', 'grainChecked', [{ kind: 'vital', target: 'crew', vital: 'health', delta: -4 }], [10, 14])]),
    ],
  }),
  grainTrace: story('grain', 2, {
    title: '返潮的源头在风道',
    description: '追查湿度曲线后，{{other}}发现霉变并非粮袋破损，而是深层暖湿空气在旧仓库冷墙上持续结露。如果不改建防潮隔层，哪怕新收的水培作物存进去也会返潮。',
    choices: [
      answer('kiln', '腾出角落搭一座简易砖砌烘干槽', '要耗费建材与柴油，能彻底解决高湿储粮难题。',
        [flag('grainKilnBuilt'), { kind: 'resources', delta: { materials: -6, diesel: -4 } }, w('bunkerGloom', -5)],
        [follow('grainKiln', 'grainDry', [], [10, 14])]),
      answer('lime', '用生石灰与木炭垫高货架，定期翻晒', '成本低得多，需要人手长期盯守。',
        [{ kind: 'resources', delta: { materials: -2 } }, w('crewStress', 3)],
        [follow('grainKiln', 'grainDry', [], [10, 14])]),
    ],
  }),
  grainKiln: story('grain', 3, {
    title: '百日储粮试运行',
    description: '新一批脱水蔬菜与干粮经过烘烤封袋，称重记录整整齐齐贴在铁门内侧。{{person}}建议趁此机会把储粮标准写进各工段交接手册，顺便清查一遍早年遗留的军用罐头。',
    variants: [{ when: [{ kind: 'flag', flag: 'grainKilnBuilt' }], description: '烘干槽运转得比预想还稳，仓内湿度终于降到了安全线以下。{{person}}把最后一批封蜡粮袋码齐，脸上露出难得的轻松。' }],
    choices: [
      answer('audit', '逐箱核验旧罐头并建立先进先出台账', '清点费时，往后能大幅减少损耗。',
        [flag('grainLedger'), w('bunkerGloom', -6), { kind: 'vital', target: 'crew', vital: 'morale', delta: 4 }],
        [follow('grainCharter', 'grainDone', [], [9, 13])]),
      answer('issue', '把临期但完好的罐头加餐发放给夜班', '能立刻提振全站干劲，库存会薄一点。',
        [{ kind: 'resources', delta: { food: -3 } }, { kind: 'vital', target: 'crew', vital: 'morale', delta: 7 }, w('bunkerGloom', -7)],
        [follow('grainCharter', 'grainDone', [], [9, 13])]),
    ],
  }),
  grainCharter: story('grain', 4, {
    title: '地下粮仓稳固运转',
    description: '连续数旬复检，深层粮仓再未出现一袋霉粮。新来的转移户看到墙上清晰的批次表与干爽的货架，心里悬着的石头终于落了地。',
    choices: [
      answer('reserve', '划出战备应急口粮专柜，永不轻动', '长线容错更高，全站更有安全感。',
        [{ kind: 'resources', delta: { food: 10, seeds: 1 } }, w('bunkerGloom', -6)]),
      answer('seed', '精选耐储种子留种，供水培室扩产', '为更长期的地下大城打下底子。',
        [{ kind: 'resources', delta: { seeds: 2, food: 4 } }, { kind: 'vital', target: 'crew', vital: 'morale', delta: 3 }]),
    ],
  }),

  // 第 9 条跨天事件链：百日长夜与区域枢纽（大后期 82~150 天）
  hubSignal: story('hub', 1, {
    title: '来自两百公里外的长波呼号',
    description: '核冬进入深水期后，短波电台在深夜捕捉到一段极其微弱却节奏工整的莫尔斯长波。破译后确认来自两百公里外的原铁路枢纽地下掩体，他们正在寻访仍在坚持运转的民防站点，试图重建区域气象与物资通报网。',
    conditions: [{ kind: 'day', min: 82, max: 150 }, { kind: 'population', min: 8 }],
    choices: [
      answer('respond', '以 07 号站正式呼号回电，确认存活', '开启跨站联络的契机，也会让电台信号更显眼。',
        [flag('hubResponded'), w('radioAwareness', 8), w('externalHeat', 7), w('bunkerGloom', -8)],
        [follow('hubTable', 'hubLinked', [], [10, 15])]),
      answer('verify', '先按民防旧规回发无址校验码，观察对方真伪', '谨慎稳妥，建立互信会多花些日子。',
        [flag('hubCautious'), w('radioAwareness', 4)],
        [follow('hubTable', 'hubLinked', [], [11, 16])]),
    ],
  }),
  hubTable: story('hub', 2, {
    title: '三站联防频表',
    description: '对方不仅核对了旧民防口令，还传回了两份准确的气象气压趋势。加上沿途几支活跃的冬线商队，附近首次有了拼出区域通报网的可能。他们询问 07 号站是否愿意承担每周一次的中继转发。',
    choices: [
      answer('relay', '承接中继转发，换取区域气象与路线汇总', '会增加电台能耗与暴露风险，但视野将覆盖整片冬线。',
        [flag('hubRelayAccepted'), w('scavengerTrust', 12), w('externalHeat', 6), w('bunkerGloom', -7)],
        [follow('hubRelay', 'hubActive', [], [10, 14])]),
      answer('observer', '只作为接收端参与，不对外发报', '安全系数更高，话语权也会小一些。',
        [w('externalHeat', -4), w('scavengerTrust', 4)],
        [follow('hubRelay', 'hubActive', [], [10, 14])]),
    ],
  }),
  hubRelay: story('hub', 3, {
    title: '暴雪中的联合预警',
    description: '一场罕见的辐射暴雪席卷北坡。靠着刚搭起来的通报网，07 号站提前半天收到气压骤降与巡队撤离的消息，不仅免于门防偷袭，还帮一支被困商队指明了避风谷。',
    variants: [{ when: [{ kind: 'flag', flag: 'hubRelayAccepted' }], title: '07 号站成为冬线灯塔',
      description: '暴雪夜里，07 号站的转发信号稳稳穿过静电干扰，把避风坐标送到了三支外围小队耳中。值班室里，{{person}}和{{other}}听着耳机里此起彼伏的“收到”，眼眶都有些发酸。' }],
    choices: [
      answer('coordinate', '继续协调沿线站点互通余缺', '07 号站的声望将在废土上真正立起来。',
        [flag('hubLeader'), w('scavengerTrust', 12), w('warlordAttention', -6), { kind: 'vital', target: 'crew', vital: 'morale', delta: 6 }],
        [follow('hubCompact', 'hubLegacy', [], [10, 14])]),
      answer('consolidate', '优先把联防情报用于加固本站深层运转', '务实稳健，先保住自家百日基业。',
        [w('bunkerGloom', -6), w('externalHeat', -6)],
        [follow('hubCompact', 'hubLegacy', [], [10, 14])]),
    ],
  }),
  hubCompact: story('hub', 4, {
    title: '霜线百日公约',
    description: '核冬依旧漫长，但 07 号站不再是一座孤岛。长波电台里固定响起三座地下站的整点报时，冬线商队把这里记作最守信的换防锚点。{{person}}在编年史扉页郑重写下：灯火未熄，人还在。',
    choices: [
      answer('charter', '签署区域互助备忘，开放定点物资换防', '为百日后的地下大城赢得长期稳定补给与声望。',
        [{ kind: 'resources', delta: { precisionParts: 2, antibiotics: 3, filters: 3, leadSheets: 2 } }, w('bunkerGloom', -12), w('scavengerTrust', 10),
          { kind: 'vital', target: 'crew', vital: 'morale', delta: 8 }]),
      answer('archive', '封存公约副本，维持低功耗长线值守', '低调长存，把每一度电和每一份粮都留给未来。',
        [{ kind: 'resources', delta: { diesel: 12, food: 12, water: 12 } }, w('externalHeat', -10), w('bunkerGloom', -8)]),
    ],
  }),
} satisfies Partial<Record<EventId, EventDefinition>>
