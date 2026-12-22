import type { EventDefinition, EventId } from '../../types/events'
import { dailyEvents } from './daily'
import { extendedDailyEvents } from './dailyExtended'
import { operationsEvents } from './operations'
import { stories } from './stories'
import { extendedStories } from './storiesExtended'

export { initialWorld, storySources } from './definitions'
export const events: Record<EventId, EventDefinition> = {
  ...stories, ...extendedStories, ...dailyEvents, ...extendedDailyEvents, ...operationsEvents,
  fieldMemorial: {
    kind: 'memorial',
    title: '值班簿没有划去的名字',
    description: '{{fallen}}没能回到防爆门内。战友把辨认出的遗物放在值班桌上。有人在排班纸背面写下：报到时，他们还和从前一样，把最后一盏灯留给了同伴。',
    choices: [{ id: 'remember', label: '在值班簿中为他们留下名字', intuition: '战友会记住这一班。' }],
  },
}
export const eventIds = Object.keys(events) as EventId[]
