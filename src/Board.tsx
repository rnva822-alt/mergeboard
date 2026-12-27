import { useState, type DragEvent } from 'react'
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  Plus,
  Split,
} from 'lucide-react'
import { lanes, type Card, type Lane, type Side } from './crdt'
import { people } from './example'

interface BoardProps {
  side: Side
  cards: Card[]
  outbox: number
  connected: boolean
  readOnly: boolean
  conflictIds: Set<string>
  onOpen: (card?: Card, lane?: Lane) => void
  onMove: (card: Card, lane: Lane) => void
  onArchive: () => void
  onSend: () => void
}

const laneIcons = { 'To do': Circle, 'In progress': CircleDot, Done: CircleCheck }

export function Board({
  side,
  cards,
  outbox,
  connected,
  readOnly,
  conflictIds,
  onOpen,
  onMove,
  onArchive,
  onSend,
}: BoardProps) {
  const [hover, setHover] = useState<Lane | null>(null)
  const archived = cards.filter((card) => card.archived).length
  const tag = 'text/x-mergeboard-' + side.toLowerCase()
  const Arrow = side === 'A' ? ArrowRight : ArrowLeft

  function over(e: DragEvent, lane: Lane) {
    if (readOnly || !e.dataTransfer.types.includes(tag)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setHover(lane)
  }

  function drop(e: DragEvent, lane: Lane) {
    e.preventDefault()
    setHover(null)
    const card = cards.find((item) => item.id === e.dataTransfer.getData(tag))
    if (!readOnly && card && card.lane !== lane) onMove(card, lane)
  }

  return (
    <section className="board" data-side={side} aria-label={`Replica ${side} · ${people[side]}`}>
      <header className="board-header">
        <div className="person">
          <span className="avatar">{side}</span>
          <h2>
            {people[side]}
            <small>Replica {side}</small>
          </h2>
        </div>
        <div className="board-actions">
          <button
            className="icon"
            disabled={readOnly}
            title="Archived cards"
            aria-label={`Archived cards on replica ${side}, ${archived} cards`}
            onClick={onArchive}
          >
            <Archive size={16} />
            {archived > 0 && <span>{archived}</span>}
          </button>
          <button
            className="add-button"
            disabled={readOnly}
            onClick={() => onOpen()}
            aria-label={`Add card to replica ${side}`}
          >
            <Plus size={15} /> Add card
          </button>
        </div>
      </header>
      <div className="lanes">
        {lanes.map((lane) => {
          const items = cards.filter((card) => !card.archived && card.lane === lane)
          const LaneIcon = laneIcons[lane]
          return (
            <div
              className={hover === lane ? 'lane drop-target' : 'lane'}
              key={lane}
              onDragOver={(e) => over(e, lane)}
              onDrop={(e) => drop(e, lane)}
            >
              <h3>
                <LaneIcon size={14} />
                <span>{lane}</span>
                <b>{items.length}</b>
              </h3>
              {items.map((card) => {
                const conflict = conflictIds.has(card.id)
                return (
                  <button
                    className={conflict ? 'card conflict' : 'card'}
                    key={card.id}
                    disabled={readOnly}
                    draggable={!readOnly}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData(tag, card.id)
                    }}
                    onDragEnd={() => setHover(null)}
                    onClick={() => onOpen(card)}
                    title={`${card.title} · ${card.priority} priority · Click to edit${conflict ? ' · Concurrent changes' : ''}`}
                  >
                    <span className="card-title">{card.title}</span>
                    <span className="card-bottom">
                      <span className="priority" data-level={card.priority}>
                        <i aria-hidden="true">
                          <b />
                          <b />
                          <b />
                        </i>
                        {card.priority}
                      </span>
                      {conflict && <Split size={14} aria-label="Concurrent edits" />}
                    </span>
                  </button>
                )
              })}
              {!items.length && (
                <button
                  className="drop-empty"
                  disabled={readOnly}
                  onClick={() => onOpen(undefined, lane)}
                  title="Add a card"
                >
                  <CircleDashed size={15} /> Empty
                </button>
              )}
            </div>
          )
        })}
      </div>
      <footer className="outbox">
        <span className="outbox-status">
          {outbox ? <strong>{outbox}</strong> : <Check size={16} />}
          {outbox
            ? `outgoing ${outbox === 1 ? 'edit' : 'edits'}`
            : connected
              ? 'Up to date'
              : 'Nothing to send'}
        </span>
        <div className="wire" aria-hidden="true">
          {Array.from({ length: Math.min(outbox, 6) }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <button
          className="send"
          onClick={onSend}
          disabled={!outbox || readOnly}
          aria-label={`Deliver one operation from ${side}`}
        >
          {side === 'B' && <Arrow size={14} />}Send next{side === 'A' && <Arrow size={14} />}
        </button>
      </footer>
    </section>
  )
}
