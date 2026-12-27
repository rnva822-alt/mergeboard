import { useState } from 'react'
import { ArrowDown, Check, ChevronRight, CircleCheck, GitMerge, ListTree, Repeat2 } from 'lucide-react'
import { dot, fields, sideOf, type Card, type Conflict, type Log, type Op, type Workspace } from './crdt'
import { describe, display, names } from './ui'

interface ReviewProps {
  cards: Card[]
  left: Card[]
  right: Card[]
  connected: boolean
  readOnly: boolean
  resolve: (conflict: Conflict, winner: Op) => void
}

export function Review({ cards, left, right, connected, readOnly, resolve }: ReviewProps) {
  const conflicts = cards.flatMap((card) => card.conflicts)
  const byLeft = new Map(left.map((card) => [card.id, card]))
  const byRight = new Map(right.map((card) => [card.id, card]))
  // A merge that contributes fields from each replica needs no manual choice.
  const combined = cards.find((card) => {
    const a = byLeft.get(card.id),
      b = byRight.get(card.id)
    return (
      a &&
      b &&
      !card.conflicts.length &&
      fields.some((field) => a[field] !== card[field]) &&
      fields.some((field) => b[field] !== card[field])
    )
  })

  return (
    <section className="review" aria-labelledby="merge-title">
      <div className="section-title">
        <h2 id="merge-title">
          <GitMerge size={19} />
          {connected ? 'Merge result' : 'Merge preview'}
        </h2>
        {!!conflicts.length && (
          <span className="pill">
            {conflicts.length} {conflicts.length === 1 ? 'conflict' : 'conflicts'}
          </span>
        )}
      </div>
      {!conflicts.length && (
        <div className="resolved">
          <CircleCheck size={23} />
          <div>
            <h3>{connected ? 'Both copies agree' : 'No competing values'}</h3>
            <p>
              {connected
                ? 'Both boards have the same operations. Pause sync to make independent edits.'
                : 'The current changes can merge without a choice. Both copies will keep the latest edit to each field.'}
            </p>
          </div>
        </div>
      )}
      {conflicts.map((conflict) => {
        const { field, winner, contenders } = conflict
        const card = cards.find((item) => item.id === conflict.card)!
        return (
          <div className="decision" key={conflict.card + field}>
            <p>
              <b>{names[field]}</b> · Independent edits to “{card.created.changes.title}”.
            </p>
            <div className="variants">
              {contenders.map((op) => (
                <button
                  key={dot(op)}
                  className={op === winner ? 'variant chosen' : 'variant'}
                  data-side={sideOf(op)}
                  disabled={!connected || readOnly}
                  onClick={() => resolve(conflict, op)}
                  title={`${dot(op)} · Logical time ${op.clock}`}
                >
                  <span className="variant-title">
                    <span className="mini">{sideOf(op)}</span>
                    {op === winner ? (
                      <span className="default">
                        <Check size={13} />
                        Default
                      </span>
                    ) : (
                      'Alternative'
                    )}
                  </span>
                  <strong>{display(op.changes[field])}</strong>
                  {connected && !readOnly && (
                    <span className="keep">
                      Keep this value <ChevronRight size={13} />
                    </span>
                  )}
                </button>
              ))}
            </div>
            <p className="reason">
              {contenders.filter((op) => op.clock === winner.clock).length > 1
                ? `Logical times tie at ${winner.clock}. Writer ID breaks the tie.`
                : `Logical time ${winner.clock} is highest.`}{' '}
              {connected
                ? 'Choosing a value records a new edit on A.'
                : 'Reconnect to choose either value.'}
            </p>
          </div>
        )
      })}
      {combined && (
        <p className="combined">
          <CircleCheck size={16} />
          <span>
            “{combined.title}” combines edits automatically · {combined.lane},{' '}
            {combined.priority.toLowerCase()} priority.
          </span>
        </p>
      )}
    </section>
  )
}

interface JournalProps {
  ops: Log
  cards: Card[]
  board: Workspace
  inspect: (op: Op) => void
  resend: (op: Op) => void
  readOnly: boolean
}

export function Journal({ ops, cards, board, inspect, resend, readOnly }: JournalProps) {
  const [limit, setLimit] = useState(5)
  const left = new Set(board.A.map(dot))
  const right = new Set(board.B.map(dot))
  const latest = [...ops].reverse()
  const common = latest.find((op) => left.has(dot(op)) && right.has(dot(op)))
  const byId = new Map(cards.map((card) => [card.id, card]))

  return (
    <section className="journal" aria-labelledby="log-title">
      <div className="section-title">
        <h2 id="log-title">
          <ListTree size={19} />
          Operation log <span>{ops.length}</span>
        </h2>
        <button
          className="text-btn"
          title="Deliver the latest shared operation a second time"
          disabled={!common || readOnly}
          onClick={() => common && resend(common)}
        >
          <Repeat2 size={15} />
          Test duplicate
        </button>
      </div>
      {latest.slice(0, limit).map((op) => {
        const a = left.has(dot(op)),
          b = right.has(dot(op))
        return (
          <button key={dot(op)} className="log-row" onClick={() => inspect(op)} data-side={sideOf(op)}>
            <span className="mini">{sideOf(op) === 'Base' ? '•' : sideOf(op)}</span>
            <span className="op-text">{describe(op, byId.get(op.card))}</span>
            <span className="copies">{a && b ? 'Both' : a ? 'A only' : 'B only'}</span>
            <ChevronRight size={14} />
          </button>
        )
      })}
      {limit < ops.length && (
        <button className="show-more text-btn" onClick={() => setLimit((n) => n + 25)}>
          <ArrowDown size={13} />
          Show {Math.min(25, ops.length - limit)} more
        </button>
      )}
    </section>
  )
}
