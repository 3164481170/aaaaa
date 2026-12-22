import type { EventDefinition, EventId } from '../../types/events'
import { dailyEvents } from './daily'
import { stories } from './stories'

export { initialWorld, storySources } from './definitions'
export const events: Record<EventId, EventDefinition> = { ...stories, ...dailyEvents }
export const eventIds = Object.keys(events) as EventId[]
