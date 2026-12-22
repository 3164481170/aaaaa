export type BasicResource =
  | 'power' | 'water' | 'food' | 'scrap' | 'materials' | 'diesel' | 'biogas'

export type ScarceResource =
  | 'precisionParts' | 'blueprints' | 'antibiotics' | 'leadSheets' | 'filters' | 'seeds'

export type MedicalResource = 'dressings' | 'splints' | 'supportKits'

export type ResourceId = BasicResource | ScarceResource | MedicalResource
export type ResourceAmounts = Partial<Record<ResourceId, number>>
export type Inventory = Record<ResourceId, number>

export interface ResourceDefinition<Kind extends 'basic' | 'scarce' | 'medical'> {
  name: string
  unit: string
  kind: Kind
}

export type ResourceCatalog = {
  [Id in ResourceId]: ResourceDefinition<Id extends BasicResource ? 'basic' : Id extends MedicalResource ? 'medical' : 'scarce'>
}
