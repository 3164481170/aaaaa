import type { EventDefinition, EventId } from '../../types/events'
import { answer, follow, influence as w, remember as flag, story } from './definitions'

export const stories = {
  doorKnock: story('door', 1, {
    title: '防爆门外的敲击',
    description: '风刮走了门缝里的雪。观察镜下，一个女人用衣襟裹住昏沉的女儿。她说北坡的人沿着足迹寻找离队者。{{person}}把手放在门栓上，等候你的命令。',
    conditions: [{ kind: 'day', min: 2, max: 10 }, { kind: 'population', min: 1 }],
    choices: [
      answer('vestibule', '在门斗里接收母女，安排隔离照料', '需要动用配给，门口也可能被盯上。',
        [flag('doorAided'), w('scavengerTrust', 12), w('externalHeat', 12)],
        [follow('doorTracks', 'doorWitness', [w('warlordAttention', 6)]), {
          flag: 'vestibuleRations', after: [1, 2], effects: [{ kind: 'resources', delta: { food: -2, water: -3 } }],
        }]),
      answer('outside', '隔门递出保温毯，请她们沿民防标记走', '能减少接触，门岗会挂念她们。', [w('bunkerGloom', 7), w('externalHeat', 3)],
        [follow('doorTracks', 'doorWitness', [w('scavengerTrust', 2)])]),
    ],
  }),
  doorTracks: story('door', 2, {
    title: '冻雪里的回信',
    description: '观察镜边多了一截系蓝布的树枝。拾荒者认出这是一张报平安的便条：母女已经到达北坡道班房，沿途有人打听哪座门还亮着灯。',
    variants: [{ when: [{ kind: 'flag', flag: 'doorAided' }], title: '母亲留下的纸条',
      description: '母女离开临时门斗前留了道班房的地址。女人说，北坡巡队把接受过救助的人都记在了一张名单上。{{other}}把纸条夹进来访簿。' }],
    choices: [
      answer('share', '托拾荒者代递报平安的便条', '地表的口碑会传开，也会多出见证人。',
        [w('scavengerTrust', 8), w('externalHeat', 7)], [follow('doorCensus', 'doorTrail', [w('warlordAttention', 3)])]),
      answer('archive', '把纸条封入值班档案，暂不回信', '能平息一些传闻，{{person}}会觉得欠她们一句交代。',
        [w('externalHeat', -8), w('bunkerGloom', 5)], [follow('doorCensus', 'doorTrail')]),
    ],
  }),
  doorCensus: story('door', 3, {
    title: '北坡的查户口',
    description: '道班房传来消息：北坡巡队正在清点住户。他们听见过母女的事，但手里只有一份模糊的口述。{{person}}询问来访簿该交给谁保管。',
    variants: [{ when: [{ kind: 'world', variable: 'warlordAttention', min: 27 }], title: '门外摊开的名单',
      description: '两名北坡巡队的登记员递来一张盖章的求证单。母女的名字已被写在上面，旁边留有“接触过的住户”一栏。{{person}}捏着手抄的来访簿等你回复。' }],
    choices: [
      answer('privacy', '拒绝交出姓名，只转达两人已获得照料', '能保护来访者，巡队会继续打听。',
        [flag('doorProtected'), w('warlordAttention', 9), w('scavengerTrust', 8)],
        [follow('doorDeparture', 'doorRelease', [w('externalHeat', -4)])]),
      answer('mediator', '由中立道班员转交匿名收条', '可能让巡队撤走，也需要旁人愿意担保。',
        [w('warlordAttention', -7), w('bunkerGloom', 2)], [follow('doorDeparture', 'doorRelease')]),
    ],
  }),
  doorDeparture: story('door', 4, {
    title: '道班房熄灯以后',
    description: '母女去了更远的居民点。最后传来的便条没有署名，只附上一处道班库的方位，提醒天一转暖，道路就会塌陷。',
    variants: [{ when: [{ kind: 'flag', flag: 'doorProtected' }], title: '留下道班库钥匙的人',
      description: '女人托人归还了毯子，还捎来道班库的钥匙。女儿已经能自己走路。巡队此刻仍在别处逐户问询。' }],
    choices: [
      answer('record', '登记北坡道班库的位置', '道路很快会失去通行条件。',
        [{ kind: 'unlockZone', zone: 'ridgeStop' }, w('scavengerTrust', 5)]),
      answer('close', '收下便条，封存沿途地址', '这份档案会留在门岗。',
        [w('warlordAttention', -6), w('bunkerGloom', -5)]),
    ],
  }),
  pipeEcho: story('pipes', 1, {
    title: '管线尽头的叩响',
    description: '熄灯后，{{person}}听见旧管线里传来有规律的撞击。{{other}}翻出人防图，找到一处未标注通路的密闭隔墙。回声也可能来自市政管网的夜间泄压。',
    conditions: [{ kind: 'day', min: 4, max: 16 }, { kind: 'any', of: [
      { kind: 'depth', min: 6 }, { kind: 'day', min: 6 },
    ] }],
    choices: [
      answer('inspect', '用现有检修口查线并记录水痕', '有人要在潮湿的暗处多值一班。',
        [flag('pipeSurveyed'), w('bunkerGloom', -3)], [follow('pipeSurvey', 'pipeEchoFollow')]),
      answer('shut', '关掉旧支管，先把净水留给生活区', '异响会停一阵，也会失去水样。',
        [w('groundwaterContamination', 4)], [follow('pipeSurvey', 'pipeEchoFollow', [w('bunkerGloom', 5)])]),
    ],
  }),
  pipeSurvey: story('pipes', 2, {
    title: '密闭隔墙后的图例',
    description: '厂印显示这根管子通向停用的市政泵站。墙角长出盐花，通风道一送风便扬起陈灰。{{person}}把密封沿线的暗色痕迹都描了下来。',
    variants: [{ when: [{ kind: 'flag', flag: 'pipeSurveyed' }], description: '检修本上的水痕与旧泵站的工况记录相符。{{person}}看到密闭门下有一条新潮痕，灰尘正被气流带进有人值守的区域。' }],
    choices: [
      answer('isolate', '隔离旧风道，分开登记两侧水样', '耗费拆检工时，能减少串污。',
        [flag('pipeIsolated'), w('groundwaterContamination', -9), w('falloutIntensity', -3)], [follow('pipeSeal', 'pipePressure')]),
      answer('retain', '维持管压，只加密巡视', '供水较稳，灰尘可能随气流带入值班区。',
        [w('groundwaterContamination', 7)], [follow('pipeSeal', 'pipePressure', [w('bunkerGloom', 5)])]),
    ],
  }),
  pipeSeal: story('pipes', 3, {
    title: '封闭门上的工号',
    description: '旧密闭门被当作器材封存门多年。门里没有人，只有水位记录和一箱发软的设备手册。{{other}}发现排风滤网上的灰与医务室送来的积尘样本同色。',
    variants: [{ when: [{ kind: 'world', variable: 'groundwaterContamination', min: 18 }],
      description: '积水涨到了封存箱腰部，泵房的最后一页记录被泡烂。{{other}}从盒底找出半张附库图。灰尘和水样已经无法分开登记。' }],
    choices: [
      answer('share', '把旧记录和积尘线索交给医务室',
        '可能帮助查清咳嗽来源；有些档案需要舍弃。', [flag('pipeMedicalFile'), w('bunkerGloom', -6)],
        [follow('pipeArchive', 'pipeMap', [w('groundwaterContamination', -3)])]),
      answer('salvage', '先打包设备手册，封存积水区',
        '设备资料或可保住，病因仍难确认。', [w('groundwaterContamination', -3)], [follow('pipeArchive', 'pipeMap')]),
    ],
  }),
  pipeArchive: story('pipes', 4, {
    title: '泵站附库的蓝印',
    description: '被压在设备手册中间的一页蓝印晾干了。上面有市政泵站附库的位置，以及旧检修调度留下的封存日期。剩下的入库通道可能只在短期内畅通。',
    choices: [
      answer('log', '抄录市政泵站附库的坐标', '为后续侦察留下窗口。', [{ kind: 'unlockZone', zone: 'pumpAnnex' }]),
      answer('seal', '用蓝印重排管线，档案原件留站', '能改善地下配水。', [w('groundwaterContamination', -8), w('bunkerGloom', -4)]),
    ],
  }),
  lungWard: story('lungs', 1, {
    title: '帘子后面的咳嗽',
    description: '几个人的夜咳多了。袖口粘着灰，床脚返潮，病历却没法凭这些就写上同一个诊断。{{person}}想给重症留一片安静、远离风口的地方。',
    conditions: [{ kind: 'day', min: 6, max: 18 }, { kind: 'population', min: 2 }, { kind: 'any', of: [
      { kind: 'world', variable: 'falloutIntensity', min: 33 }, { kind: 'day', min: 8 },
    ] }],
    choices: [
      answer('triage', '先腾出安静床位，把护理留给症状较重的人', '会压缩普通床位，也能缓解重症负担。',
        [flag('lungTriage'), w('bunkerGloom', -4)], [follow('lungLedger', 'lungReview')]),
      answer('equal', '维持统一配给，给他们留出休息时间', '看起来公平，有些人的病势却可能拖久。',
        [w('bunkerGloom', 5)], [follow('lungLedger', 'lungReview', [
          { kind: 'vital', target: 'crew', vital: 'morale', delta: -2 },
          { kind: 'injury', target: 'other', injury: 'lungInfection' },
        ])]),
    ],
  }),
  lungLedger: story('lungs', 2, {
    title: '一张划过的护理表',
    description: '同住的人开始互相记换班和夜咳的时刻。护理表经过争论，被划了又改。{{other}}担心优先顺序迟早会被当成谁更值得活下去。',
    variants: [{ when: [{ kind: 'flag', flag: 'lungTriage' }], description: '医务室外贴出匿名护理表。第一批病人的发热退了，而陪着失眠的人也越来越多。{{other}}想让大家听到为什么要分轻重缓急。' }],
    choices: [
      answer('explain', '公开护理原则，由照料者共同复核', '解释会占用轮班，能减少相互猜测。', [flag('lungOpenLedger'), w('bunkerGloom', -8)],
        [follow('lungSource', 'lungSamples')]),
      answer('private', '病历留在医务室，替负担重的人换班', '保护隐私，仍会有人不理解调整。',
        [w('bunkerGloom', 2)], [follow('lungSource', 'lungSamples')]),
    ],
  }),
  lungSource: story('lungs', 3, {
    title: '样本袋里的灰',
    description: '部分症状和返潮的风道有关。药物可以照顾病人，却不能让旧值班室干燥。医务员建议先停用最潮的床位，再继续观察。',
    variants: [{ when: [{ kind: 'flag', flag: 'pipeMedicalFile' }], title: '病案与管线记录对上了',
      description: '检修日期与夜咳加重的日期相符。两份记录终于可以放在一张桌上对照。{{person}}请你确定，是先搬离受影响的床位，还是等待地表巡诊点回话。' }],
    choices: [
      answer('relocate', '挪出受影响的床位，安排轮替照护', '会挤占空间，能减少持续接触。',
        [w('falloutIntensity', -6), w('bunkerGloom', -6)], [follow('lungRecovery', 'lungClearance')]),
      answer('notify', '向地表防疫值班点发出求助', '可能找回补给，也会留下电台活动痕迹。',
        [flag('lungCalled'), w('externalHeat', 9)], [follow('lungRecovery', 'lungClearance', [w('scavengerTrust', 4)])]),
    ],
  }),
  lungRecovery: story('lungs', 4, {
    title: '巡诊车的纸条',
    description: '几位病人已经能自己下床。巡诊点撤走前留下了停靠在旧校门旁的车厢位置。里面也许还有护理物资，积雪融化前仍能走到那里。',
    choices: [
      answer('register', '登记巡诊车，留给后续侦察', '物资窗口短，地址应当保管好。', [{ kind: 'unlockZone', zone: 'aidTrailer' }]),
      answer('keep', '把现有看护经验编入医务交接簿', '恢复需要时间，照护经验能留下。', [w('bunkerGloom', -9),
        { kind: 'vital', target: 'crew', vital: 'morale', delta: 3 }]),
    ],
  }),
  radioReport: story('radio', 1, {
    title: '无人登记的短波频段',
    description: '夜间收听记录上多出一个没有登记的呼号。呼叫者每次只读一条气象观测和一段路况，末尾询问谁还能给往来的拾荒者留一盏灯。',
    conditions: [{ kind: 'day', min: 8, max: 20 }, { kind: 'any', of: [
      { kind: 'room', room: 'radio' }, { kind: 'day', min: 10 },
    ] }],
    choices: [
      answer('reply', '用民防呼号应答，只交换气象记录', '容易建立信用，也会被别的收听者记住。',
        [flag('radioReplied'), w('scavengerTrust', 9), w('externalHeat', 8), w('radioAwareness', 3)],
        [follow('radioTrade', 'radioContact')]),
      answer('listen', '保持静默，记录对方的报时与频段', '隐蔽性较好，来往会慢一些。', [w('externalHeat', -4)], [follow('radioTrade', 'radioContact')]),
    ],
  }),
  radioTrade: story('radio', 2, {
    title: '路况换路况',
    description: '神秘呼号属于一支靠修理电池维生的商队。他们提出先交换真实路况，等大家都守约，再谈仓库和物资。',
    variants: [{ when: [{ kind: 'world', variable: 'scavengerTrust', min: 43 }], title: '有人替你作了担保',
      description: '商队说已有两个地表住户愿意替站里作证。接线员没提你的门址，只问上次报告的道路是否仍能通行。' }],
    choices: [
      answer('verify', '只交换复核过的路况，不承诺物资', '往来可能慢慢变得稳定。',
        [w('scavengerTrust', 10), w('externalHeat', 4)], [follow('railCoordinates', 'radioExchange')]),
      answer('wait', '请商队先与道班房核对说法', '能减少误会，关系也可能冷下来。',
        [w('externalHeat', -4), w('scavengerTrust', -4)], [follow('railCoordinates', 'radioExchange')]),
    ],
  }),
  railCoordinates: story('radio', 3, {
    title: '铁路检修场方位',
    description: '商队掌握一处铁路检修场的方位，但北坡巡队也在询问仓库。接线员请你先确认，站里能否守住这条消息。',
    variants: [{ when: [{ kind: 'world', variable: 'warlordAttention', min: 24 }], title: '被截去一半的电文',
      description: '商队的电文在铁路检修场的名字后戛然而止。另一部电台紧接着询问谁还在使用民防呼号。{{person}}建议把这份抄报锁进值班柜。' }],
    choices: [
      answer('private', '约定将位置只记在站内纸图上', '能保护商队，又会多担一份保管责任。',
        [flag('radioConfidence'), w('scavengerTrust', 8), w('externalHeat', -5)], [follow('radioFarewell', 'radioLastCall')]),
      answer('public', '请商队自行决定是否向附近住户公布', '会让更多人受益，也可能招来围观。',
        [w('warlordAttention', 8), w('scavengerTrust', 3)], [follow('radioFarewell', 'radioLastCall')]),
    ],
  }),
  radioFarewell: story('radio', 4, {
    title: '最后一次整点报时',
    description: '商队准备离开这段线路。最后一次整点报时后，他们念出检修场的参照物，提醒入口附近很快会结冰积雪。',
    variants: [{ when: [{ kind: 'flag', flag: 'radioConfidence' }, { kind: 'world', variable: 'scavengerTrust', min: 45 }],
      title: '约好的纸图',
      description: '商队守约把坐标交给站里，还说下次经过会试着呼叫同一个值班员。{{person}}把路线抄在不对外转发的纸图上。' }],
    choices: [
      answer('record', '登记铁路检修场坐标，等待合适时机侦察',
        '这条线路的通行窗口有限。', [{ kind: 'unlockZone', zone: 'railDepot' }, w('scavengerTrust', 3)]),
      answer('end', '回送平安电文，封存频段记录', '信任仍会留在地表。', [w('externalHeat', -5), w('scavengerTrust', 5)]),
    ],
  }),
} satisfies Partial<Record<EventId, EventDefinition>>
