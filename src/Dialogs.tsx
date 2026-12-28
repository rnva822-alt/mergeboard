import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Archive, Download, RotateCcw, Upload, X } from 'lucide-react'
import {
  fields,
  lanes,
  priorities,
  dot,
  type Card,
  type Fields,
  type Lane,
  type Log,
  type Op,
  type Side,
  type Workspace,
} from './crdt'
import { people, sides } from './example'
import { decode, encode, fileLimit } from './storage'
import { previewImport } from './preview'
import { display, names } from './ui'

export type Modal =
  | { kind: 'edit'; side: Side; card?: Card; lane?: Lane }
  | { kind: 'archive'; side: Side }
  | { kind: 'op'; op: Op }
  | { kind: 'help' | 'files' }

type Close = { close: () => void }

function Dialog({
  title,
  children,
  close,
  side,
}: Close & { title: string; children: ReactNode; side?: Side }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    node.querySelector<HTMLInputElement>('input[type=text]')?.focus()
    return () => node.close()
  }, [])

  return (
    <dialog ref={dialog} aria-labelledby={id} onCancel={close} data-side={side}>
      <div className="dialog-body">
        <header>
          <h2 id={id}>
            {side && <span className="mini">{side}</span>}
            {title}
          </h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X size={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

type EditorProps = Close & {
  side: Side
  card?: Card
  lane?: Lane
  submit: (changes: Partial<Fields>) => string | undefined
}

export function Editor({ side, card, lane, submit, close }: EditorProps) {
  const [error, setError] = useState('')
  const [title, setTitle] = useState(card?.title ?? '')

  return (
    <Dialog title={card ? 'Edit card' : 'Add a card'} side={side} close={close}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!title.trim()) return
          const data = new FormData(event.currentTarget)
          const next: Fields = {
            title: title.trim(),
            lane: data.get('lane') as Lane,
            priority: data.get('priority') as Fields['priority'],
            archived: false,
          }
          // Untouched fields must not overwrite changes made on the other replica.
          const changes = Object.fromEntries(
            fields.filter((key) => card?.[key] !== next[key]).map((key) => [key, next[key]]),
          )
          if (!Object.keys(changes).length) return close()
          setError(submit(changes) ?? '')
        }}
      >
        <label>
          Title
          <input
            type="text"
            placeholder="What needs doing?"
            maxLength={96}
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <div className="form-grid">
          <label>
            Column
            <select name="lane" defaultValue={card?.lane ?? lane ?? 'To do'}>
              {lanes.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select name="priority" defaultValue={card?.priority ?? 'Medium'}>
              {priorities.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="hint">
          This edit starts on {people[side]}’s copy, replica {side}.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          {card && (
            <button
              type="button"
              className="text-btn"
              onClick={() => setError(submit({ archived: true }) ?? '')}
            >
              <Archive size={15} />
              Archive
            </button>
          )}
          <button className="btn primary" type="submit" disabled={!title.trim()}>
            {card ? 'Save changes' : 'Add card'}
          </button>
        </footer>
      </form>
    </Dialog>
  )
}

export function ArchiveDialog({
  side,
  cards,
  restore,
  close,
}: Close & {
  side: Side
  cards: Card[]
  restore: (card: Card) => string | undefined
}) {
  const [error, setError] = useState('')
  return (
    <Dialog title="Archived cards" close={close} side={side}>
      {!cards.length && (
        <p>No archived cards on replica {side}. Open a card and choose Archive to put it here.</p>
      )}
      {cards.map((card) => (
        <div className="archived" key={card.id}>
          <b>{card.title}</b>
          <button className="text-btn" onClick={() => setError(restore(card) ?? '')}>
            <RotateCcw size={15} />
            Restore
          </button>
        </div>
      ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}

export function OpDialog({ op, close }: Close & { op: Op }) {
  return (
    <Dialog title="Operation details" close={close}>
      <p>
        The writer and sequence identify this edit. The logical clock orders competing values. The{' '}
        <code>seen</code> vector records what this writer had observed.
      </p>
      <pre>{JSON.stringify({ id: dot(op), ...op }, null, 2)}</pre>
    </Dialog>
  )
}

function download(side: Side, ops: Log) {
  const url = URL.createObjectURL(new Blob([encode(ops)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `mergeboard-${side.toLowerCase()}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function Transfer({
  board,
  load,
  close,
}: Close & {
  board: Workspace
  load: (side: Side, packet: Log) => string | undefined
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<{
    side: Side
    packet: Log
    impact: ReturnType<typeof previewImport>
  } | null>(null)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])

  async function read(side: Side, file: File) {
    setBusy(true)
    setError('')
    try {
      if (file.size > fileLimit) throw new Error('Choose a file under 4 MiB.')
      const packet = decode(await file.text())
      if (active.current) setPreview({ side, packet, impact: previewImport(board, side, packet) })
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not read file.')
    } finally {
      if (active.current) setBusy(false)
    }
  }

  if (preview) {
    const { side, packet, impact } = preview
    const { cards, added, known, newConflicts, resolved } = impact
    const destination = board.connected ? 'both replicas' : `${people[side]}’s copy only`
    return (
      <Dialog key="preview" title="Review import" close={close} side={side}>
        <p>
          {added
            ? `Applying this file will update ${destination}. Nothing has changed yet.`
            : `All operations are already on ${people[side]}’s copy. Nothing to import.`}
        </p>
        <dl className="import-stats">
          <div>
            <dt>New edits</dt>
            <dd>{added}</dd>
          </div>
          <div>
            <dt>Already here</dt>
            <dd>{known}</dd>
          </div>
          <div>
            <dt>New conflicts</dt>
            <dd>{newConflicts}</dd>
          </div>
        </dl>
        {cards.length > 0 && (
          <>
            <h3 className="change-count">
              {cards.length} affected {cards.length === 1 ? 'card' : 'cards'}
              {resolved > 0 && <small>{resolved} conflicts cleared</small>}
            </h3>
            <div className="import-list" tabIndex={0} role="region" aria-label="Proposed card changes">
              {cards.map((card) => (
                <section key={card.id}>
                  <h4>
                    {card.created && <span>New</span>}
                    {card.title}
                  </h4>
                  {!card.changes.length && <p>History only. The visible values stay the same.</p>}
                  {card.changes.map((change) => (
                    <div key={change.field}>
                      <p>
                        {names[change.field]} ·{' '}
                        {change.from !== undefined && change.from !== change.to && (
                          <>{display(change.from)} → </>
                        )}
                        <strong>{display(change.to)}</strong>
                      </p>
                      {change.alternatives.length > 0 && (
                        <p className="alternatives">
                          Competing {change.alternatives.length === 1 ? 'value' : 'values'} ·{' '}
                          {change.alternatives.map(display).join(' · ')}
                        </p>
                      )}
                      {change.resolved && <p className="cleared">Conflict cleared</p>}
                    </div>
                  ))}
                </section>
              ))}
            </div>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button
            className="text-btn"
            onClick={() => {
              setPreview(null)
              setError('')
            }}
          >
            Back
          </button>
          {added > 0 ? (
            <button className="btn primary" onClick={() => setError(load(side, packet) ?? '')}>
              Apply {added} {added === 1 ? 'edit' : 'edits'}
            </button>
          ) : (
            <button className="btn" onClick={close}>
              Done
            </button>
          )}
        </footer>
      </Dialog>
    )
  }

  return (
    <Dialog title="Transfer edits" close={close}>
      <p>
        Share a replica’s complete history as JSON. Review changes before applying any edits.{' '}
        {board.connected
          ? 'Sync is on, so both copies will update.'
          : 'Only the selected copy will update.'}
      </p>
      {sides.map((side) => (
        <div className="transfer" key={side} data-side={side}>
          <span className="mini">{side}</span>
          <b>
            {people[side]}
            <small>{board[side].length} operations</small>
          </b>
          <button className="btn" aria-label={`Export ${side}`} onClick={() => download(side, board[side])}>
            <Download size={15} />
            Export
          </button>
          <label className="btn file">
            <Upload size={15} />
            Import
            <input
              type="file"
              disabled={busy}
              aria-label={`Import ${side}`}
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void read(side, file)
                event.target.value = ''
              }}
            />
          </label>
        </div>
      ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="hint">
        Files include old titles and archived cards. Share only with trusted collaborators. The 4 MiB limit
        applies per file.
      </p>
    </Dialog>
  )
}

export function Guide({ close }: Close) {
  return (
    <Dialog title="How to try MergeBoard" close={close}>
      <h3>Give each copy a different edit</h3>
      <p>
        Pause sync. Open a card to rename it or pick another column. You can also drag within one copy.
        Change the same card on the other board.
      </p>
      <h3>Compare before sending</h3>
      <p>
        The merge preview reads both copies without changing them. Send next delivers the oldest missing
        operation in one direction. Reconnect &amp; merge shares everything and keeps new edits in sync.
      </p>
      <h3>Inspect a collision</h3>
      <p>
        Independent edits to different fields combine. Two competing values for one field stay in the log.
        Logical time and writer ID pick the same default on each copy. After reconnecting, choose a value to
        settle the conflict.
      </p>
      <h3>Test a redelivery</h3>
      <p>
        Test duplicate resends a known operation. Look at the log count. Repeating that ID cannot create a
        second edit.
      </p>
      <h3>Take your work elsewhere</h3>
      <p>
        Use one active tab. It simulates the link between both replicas and saves to local storage. Transfer
        edits exchanges history files with another browser. The guided demo runs separately from your saved
        cards.
      </p>
    </Dialog>
  )
}
