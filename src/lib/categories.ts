import type { CategoryId } from './types'
import type { IconName } from '../components/Icon'

export interface Category {
  id: CategoryId
  label: string
  /** CSS variable holding an Apple system colour */
  color: string
  icon: IconName
}

export const CATEGORIES: Category[] = [
  { id: 'food', label: 'Food', color: 'var(--orange)', icon: 'fork' },
  { id: 'groceries', label: 'Groceries', color: 'var(--green)', icon: 'cart' },
  { id: 'transport', label: 'Transport', color: 'var(--blue)', icon: 'car' },
  { id: 'shopping', label: 'Shopping', color: 'var(--pink)', icon: 'bag' },
  { id: 'fun', label: 'Fun', color: 'var(--purple)', icon: 'sparkles' },
  { id: 'bills', label: 'Bills', color: 'var(--yellow)', icon: 'bolt' },
  { id: 'health', label: 'Health', color: 'var(--red)', icon: 'heart' },
  { id: 'gifts', label: 'Gifts', color: 'var(--teal)', icon: 'gift' },
  { id: 'travel', label: 'Travel', color: 'var(--indigo)', icon: 'plane' },
  { id: 'friends', label: 'Friends', color: 'var(--cyan)', icon: 'person' },
  { id: 'other', label: 'Other', color: 'var(--gray)', icon: 'dots' },
]

const byId = new Map(CATEGORIES.map((c) => [c.id, c]))
export const category = (id: CategoryId): Category => byId.get(id) ?? CATEGORIES[CATEGORIES.length - 1]
