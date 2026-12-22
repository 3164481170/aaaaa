import { fieldItems, packSize } from '../data/expedition'
import type { FieldItem, FieldMember, Loadout, Packed, Pocket, Supply } from '../types/expedition'

export const ammoFor = (weapon: Loadout['weapon']) => weapon === 'pistol' ? 'pistolAmmo' : weapon === 'shotgun' ? 'shotgunAmmo' : undefined

export function dimensions(item: Pick<Packed, 'item' | 'rotated'>) {
  const spec = fieldItems[item.item]
  return item.rotated ? { width: spec.height, height: spec.width } : { width: spec.width, height: spec.height }
}

export function pocketSize(member: FieldMember, pocket: Pocket) {
  if (pocket === 'pack') return packSize
  return member.loadout.secure === 4 ? { width: 2, height: 2 } : { width: member.loadout.secure, height: 1 }
}

export function fits(member: FieldMember, packed: Packed) {
  if (packed.pocket === 'secure' && !fieldItems[packed.item].secure) return false
  const bag = pocketSize(member, packed.pocket)
  const size = dimensions(packed)
  if (!Number.isInteger(packed.x) || !Number.isInteger(packed.y) || packed.x < 0 || packed.y < 0 ||
    packed.x + size.width > bag.width || packed.y + size.height > bag.height) return false
  return !member.bag.some(item => {
    if (item.id === packed.id || item.pocket !== packed.pocket) return false
    const other = dimensions(item)
    return item.x < packed.x + size.width && item.x + other.width > packed.x &&
      item.y < packed.y + size.height && item.y + other.height > packed.y
  })
}

export function packFirst(member: FieldMember, supply: Supply & { id: string }): boolean {
  for (const rotated of [false, true]) {
    for (let y = 0; y < packSize.height; y++) {
      for (let x = 0; x < packSize.width; x++) {
        const packet = { ...supply, pocket: 'pack' as const, x, y, rotated }
        if (!fits(member, packet)) continue
        member.bag.push(packet)
        return true
      }
    }
  }
  return false
}

export function repack(member: FieldMember): boolean {
  const preserved = member.bag.filter(item => item.pocket === 'secure')
  const pack = member.bag.filter(item => item.pocket === 'pack')
    .sort((a, b) => fieldItems[b.item].width * fieldItems[b.item].height -
      fieldItems[a.item].width * fieldItems[a.item].height)
  const draft = { ...member, bag: preserved }
  if (!pack.every(item => packFirst(draft, item))) return false
  member.bag = draft.bag
  return true
}

export function mass(member: FieldMember): number {
  let base = 7 + (member.loadout.secure - 2) * 3
  if (member.loadout.light) base += fieldItems.flashlight.mass
  if (member.loadout.crowbar) base += fieldItems.crowbar.mass
  if (member.loadout.weapon !== 'none') {
    base += fieldItems[member.loadout.weapon].mass + fieldItems[ammoFor(member.loadout.weapon)!].mass * member.loaded
  }
  return member.bag.reduce((n, item) => n + fieldItems[item.item].mass * item.amount, base)
}

export function encumbrance(member: FieldMember): 0 | 1 | 2 {
  const total = mass(member)
  return total <= 36 ? 0 : total <= 62 ? 1 : 2
}
export const loadNames = ['轻装', '负荷', '超重'] as const

export function apLimit(member: FieldMember): number {
  if (member.health <= 0) return 0
  return Math.max(2, 6 - encumbrance(member) - (member.stamina < 45 ? 1 : 0) -
    (member.injuries.some(tag => tag === 'fracture' || tag === 'radiationSickness' || tag === 'bleeding') ? 1 : 0))
}

export function trimAP(member: FieldMember) {
  member.maxAp = apLimit(member)
  member.ap = Math.min(member.ap, member.maxAp)
}

export function spendSupply(member: FieldMember, id: FieldItem): boolean {
  const item = member.bag.find(entry => entry.item === id && entry.pocket === 'pack')
  if (!item) return false
  if (--item.amount === 0) member.bag = member.bag.filter(entry => entry !== item)
  return true
}
