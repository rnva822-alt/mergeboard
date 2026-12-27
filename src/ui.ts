import { type Card, type Field, type Op } from './crdt'

export const names: Record<Field, string> = {
  title: 'Title',
  lane: 'Column',
  priority: 'Priority',
  archived: 'Archive status',
}

export function display(value: string | boolean | undefined) {
  return typeof value === 'boolean' ? (value ? 'Archived' : 'Active') : value || ''
}

export function describe(op: Op, card?: Card) {
  const patch = op.changes
  const label = card?.title || op.card
  if (op.card === `${op.actor}:${op.seq}`) return 'Created “' + patch.title + '”'
  const keys = Object.keys(patch)
  if (keys.length > 1) return `Updated ${keys.length} fields on “${label}”`
  if (patch.title) return 'Set title to “' + patch.title + '”'
  if (patch.lane) return `Moved “${label}” to ${patch.lane}`
  if (patch.priority) return `Set “${label}” to ${patch.priority} priority`
  return `${patch.archived ? 'Archived' : 'Restored'} “${label}”`
}

export function randomWriter() {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return [...bytes].map((n) => n.toString(16).padStart(2, '0')).join('')
}
