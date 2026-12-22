import type { BasicResource } from '../types/resources'

export const dayDurationMs = 20_000
export const rationPerPerson = { water: 2, food: 1 }
export const maxLogEntries = 80

export interface FuelSubstitution {
  primary: 'diesel' | 'biogas'
  alternative: 'diesel' | 'biogas'
  curve: readonly { availablePrimaryFraction: number; unitsPerPrimary: number }[]
}

export const fuelSubstitutions = [
  { primary: 'diesel', alternative: 'biogas', curve: [
    { availablePrimaryFraction: 0, unitsPerPrimary: 2.5 },
    { availablePrimaryFraction: 0.5, unitsPerPrimary: 2 },
  ] },
] satisfies readonly FuelSubstitution[]

export const rationResources = ['water', 'food'] as const satisfies readonly BasicResource[]
