import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CloudOff,
  Database,
  Link2,
  Pause,
  Play,
  RotateCcw,
  Unlink,
  X,
} from 'lucide-react'
import {
  create,
  dot,
  edit,
  join,
  other,
  pending,
  project,
  receive,
  sideOf,
  sync,
  type Conflict,
  type Fields,
  type Log,
  type Op,
  type Side,
  type Workspace,
} from './crdt'
import { checkSize, localKey, restore, save } from './storage'
import { frames, initialBoard, sides } from './example'
import { randomWriter } from './ui'
import { Board } from './Board'
import { Journal, Review } from './Review'
import { ArchiveDialog, Editor, Guide, OpDialog, Transfer, type Modal } from './Dialogs'

type Persistence = 'saved' | 'unavailable' | 'stale'

function openWorkspace(): { board: Workspace; persistence: Persistence } {
  try {
    return { board: restore() ?? initialBoard, persistence: 'saved' }
  } catch {
    return { board: initialBoard, persistence: 'unavailable' }
  }
}

export function App() {
  const [start] = useState(openWorkspace)
  const [board, setBoard] = useState(start.board)
  const [storage, setStorage] = useState(start.persistence)
  const [writer] = useState(randomWriter)
  const [modal, setModal] = useState<Modal | null>(null)
  const [step, setStep] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [notice, setNotice] = useState<{ message: string; error?: boolean } | null>(null)
  const demo = step !== null
  const work = demo ? frames[step]!.board : board

  const ops = useMemo(() => join(work.A, work.B), [work])
  const cards = useMemo(() => ({ A: project(work.A), B: project(work.B) }), [work])
  const combined = useMemo(() => project(ops), [ops])
  const conflicts = new Set(combined.filter((card) => card.conflicts.length).map((card) => card.id))
  const outbox = { A: pending(work.A, work.B), B: pending(work.B, work.A) }

  useEffect(() => {
    if (!notice) return
    const timeout = setTimeout(() => setNotice(null), notice.error ? 7500 : 3900)
    return () => clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    // File exchange is explicit. A second tab must not silently replace a newer save.
    function storageChanged(event: StorageEvent) {
      if (event.key === localKey || event.key === null) setStorage('stale')
    }
    window.addEventListener('storage', storageChanged)
    return () => window.removeEventListener('storage', storageChanged)
  }, [])

  useEffect(() => {
    if (!playing || step === null || modal) return
    const timer = setTimeout(() => {
      setStep(step + 1)
      if (step + 1 === frames.length - 1) setPlaying(false)
    }, 3600)
    return () => clearTimeout(timer)
  }, [step, playing, modal])

  function close() {
    setModal(null)
  }
  function commit(action: () => Workspace, message: string): string | undefined {
    if (demo) return 'Exit the guided demo to edit your board.'
    try {
      const next = action()
      checkSize(join(next.A, next.B))
      if (storage === 'saved') {
        try {
          save(next)
        } catch {
          setStorage('unavailable')
        }
      }
      setBoard(next)
      setNotice({ message })
      close()
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'This edit could not be applied.'
      if (!modal) setNotice({ message: reason, error: true })
      return reason
    }
  }

  function change(side: Side, card: string | undefined, patch: Partial<Fields>, message = 'Edit recorded') {
    return commit(() => {
      const actor = `${side}-${writer}`
      const op = card ? edit(board[side], actor, card, patch) : create(board[side], actor, patch as Fields)
      return receive(board, side, [op])
    }, message)
  }

  function settle(conflict: Conflict, chosen: Op) {
    change(
      'A',
      conflict.card,
      { [conflict.field]: chosen.changes[conflict.field] },
      'Choice recorded on A and synced to B.',
    )
  }

  function deliver(side: Side) {
    const op = outbox[side][0]
    if (op)
      commit(
        () => receive(board, other(side), [op]),
        `One operation delivered from ${side} to ${other(side)}.`,
      )
  }

  function resend(op: Op) {
    const side = sideOf(op) === 'B' ? 'A' : 'B'
    const next = receive(board, side, [op])
    const added = next[side].length - board[side].length
    commit(() => next, `Resent ${dot(op)} to ${side}. ${added} new operations · ${ops.length} unique IDs.`)
  }

  function load(side: Side, packet: Log) {
    const added = pending(packet, board[side]).length
    return commit(
      () => receive(board, side, packet),
      `Imported to ${side} · ${added} new · ${packet.length - added} already present.`,
    )
  }

  function jump(to: number | null) {
    setPlaying(false)
    setStep(to)
  }

  function startDemo() {
    setNotice(null)
    setStep(0)
    setPlaying(true)
  }

  return (
    <>
      <header className="topbar">
        <div className="shell">
          <div className="brand">
            <img src="./mark.svg" alt="" width="33" height="33" />
            MergeBoard
          </div>
          <div className="top-actions">
            <span className="persistence">
              {storage === 'saved' ? <Database size={14} /> : <CloudOff size={15} />}
              {storage === 'saved' ? 'Local storage' : 'Memory only'}
            </span>
            <button
              className="text-btn"
              onClick={() => setModal({ kind: 'help' })}
              aria-label="How it works"
            >
              <CircleHelp size={16} />
              <span>How it works</span>
            </button>
            <button
              className="btn transfer-btn"
              onClick={() => setModal({ kind: 'files' })}
              disabled={demo}
              aria-label="Transfer edits"
            >
              <ArrowLeftRight size={16} />
              <span>Transfer edits</span>
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {storage !== 'saved' && (
          <p className="warning" role="alert">
            {storage === 'stale'
              ? 'Another tab changed the local save.'
              : 'Local storage is unavailable or full.'}{' '}
            Edits here stay in memory. Export both replicas before closing this tab.
          </p>
        )}
        <div className="page-heading">
          <div>
            <div className="title">
              <h1>Release board</h1>
              <span className={work.connected ? 'network online' : 'network'}>
                {work.connected ? <Link2 size={14} /> : <Unlink size={13} />}
                {work.connected ? 'Connected' : 'Sync paused'}
              </span>
            </div>
            <p>
              {demo
                ? 'The example runs separately from your saved board.'
                : work.connected
                  ? 'Edits on either board now reach both copies.'
                  : 'Edit either copy independently. Reconnect to merge changes.'}
            </p>
          </div>
          <div className="actions">
            {!demo ? (
              <>
                <button className="btn" onClick={startDemo}>
                  <Play size={15} />
                  Play demo
                </button>
                <button
                  className="btn primary"
                  onClick={() =>
                    commit(
                      () => (work.connected ? { ...board, connected: false } : sync(board)),
                      work.connected
                        ? 'Sync paused. Both copies can now diverge.'
                        : `Synced · ${ops.length} unique operations on each copy.`,
                    )
                  }
                >
                  {work.connected ? <Unlink size={16} /> : <Link2 size={18} />}
                  {work.connected ? 'Pause sync' : 'Reconnect & merge'}
                </button>
              </>
            ) : (
              <button className="btn" onClick={() => jump(null)}>
                <X size={16} />
                Exit demo
              </button>
            )}
          </div>
        </div>
        {demo && (
          <div className="demo">
            <strong>
              Demo {step + 1} / {frames.length}
            </strong>
            <p aria-live="polite">{frames[step]!.caption}</p>
            <div>
              <button
                className="icon"
                disabled={step === 0}
                aria-label="Previous step"
                onClick={() => jump(step - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                className="icon"
                aria-label={
                  playing ? 'Pause demo' : step === frames.length - 1 ? 'Replay demo' : 'Resume demo'
                }
                onClick={() => (step === frames.length - 1 ? startDemo() : setPlaying(!playing))}
              >
                {playing ? (
                  <Pause size={16} />
                ) : step === frames.length - 1 ? (
                  <RotateCcw size={16} />
                ) : (
                  <Play size={16} />
                )}
              </button>
              <button
                className="icon"
                disabled={step === frames.length - 1}
                aria-label="Next step"
                onClick={() => jump(step + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        )}
        <div className="boards">
          {sides.map((side) => (
            <Board
              key={side}
              side={side}
              cards={cards[side]}
              conflictIds={conflicts}
              outbox={outbox[side].length}
              connected={work.connected}
              readOnly={demo}
              onOpen={(card, lane) => setModal({ kind: 'edit', side, card, lane })}
              onMove={(card, lane) => change(side, card.id, { lane }, `Moved to ${lane} on ${side}.`)}
              onSend={() => deliver(side)}
              onArchive={() => setModal({ kind: 'archive', side })}
            />
          ))}
        </div>
        <div className="inspection">
          <Review
            cards={combined}
            left={cards.A}
            right={cards.B}
            connected={work.connected}
            readOnly={demo}
            resolve={settle}
          />
          <Journal
            ops={ops}
            cards={combined}
            board={work}
            readOnly={demo}
            inspect={(op) => setModal({ kind: 'op', op })}
            resend={resend}
          />
        </div>
        <footer className="page-footer">
          Two local replicas <span>·</span> Simulated connection <span>·</span> No backend
        </footer>
      </main>
      {notice && (
        <div className={notice.error ? 'toast issue' : 'toast'} role="status">
          {!notice.error && <Check size={17} />}
          {notice.message}
          <button onClick={() => setNotice(null)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}
      {modal?.kind === 'edit' && (
        <Editor
          side={modal.side}
          card={modal.card}
          lane={modal.lane}
          close={close}
          submit={(patch) => change(modal.side, modal.card?.id, patch)}
        />
      )}
      {modal?.kind === 'archive' && (
        <ArchiveDialog
          side={modal.side}
          cards={cards[modal.side].filter((card) => card.archived)}
          close={close}
          restore={(card) => change(modal.side, card.id, { archived: false }, 'Card restored.')}
        />
      )}
      {modal?.kind === 'files' && <Transfer board={work} load={load} close={close} />}
      {modal?.kind === 'help' && <Guide close={close} />}
      {modal?.kind === 'op' && <OpDialog op={modal.op} close={close} />}
    </>
  )
}
