# How two boards converge

MergeBoard keeps an immutable set of operations on each replica. The set is a grow-only CRDT. Cards are a projection of that set, with a multi-value register for each editable field.

The distinction matters. Both replicas can agree on the complete data and on what to display, even while the user still has a choice to make.

## Follow one edit

The example creates five cards under the writer `origin`. The fifth is called “Release copy”. Maya renames it while disconnected. This is the operation stored by replica A.

```json
{
  "actor": "A-demo",
  "seq": 1,
  "clock": 6,
  "seen": { "origin": 5 },
  "card": "origin:5",
  "changes": { "title": "Draft release notes" }
}
```

The operation ID, or dot, is `A-demo:1`. The card ID is the dot of its creation. Two independently created cards can have the same title without sharing an ID.

Leo’s rename has ID `B-demo:1` and the same `seen` vector. Each writer has observed all five initial operations. Neither has seen the other’s rename. That makes the two title writes concurrent.

### Logical time and causality

A writer increments its sequence number for each new operation. Its version vector records the greatest observed sequence per writer. The logical clock is one more than the highest clock visible locally. No wall clock participates.

Operation **y** observes **x** if `y.seen[x.actor] >= x.seq`. This rule assumes every writer produces a single unbroken sequence. The importer checks that assumption before accepting a history. The UI sends the oldest missing operation first, so local edits always start from a causally closed log.

The built-in histories use reserved, deterministic writer names. User edits use a side prefix and a fresh random 64-bit suffix per page load. A repeated ID with different contents causes an error, leaving the previous workspace intact.

## From operations to cards

[The projection](../src/crdt.ts) groups operations by card ID. It holds patches out of view until the creation operation is present. For each of `title`, `lane`, `priority` and `archived`, it then performs the following steps.

1. Read the operations in ascending order of logical clock, ASCII writer ID and sequence number. This order respects causality because each write increases the clock beyond every dependency.
2. Ignore operations that do not touch this field. For each remaining write, remove the earlier values that the writer observed, then add the new value.
3. Display the greatest remaining write in the same deterministic order. Retain all competing writes. Show a conflict when at least two remaining values differ.

With equal clocks, `B-demo` sorts after `A-demo`, so the example displays Leo’s title. The choice means nothing about who typed last. Either replica would reach the same result.

The editor submits only changed fields. Raising a card’s priority leaves a concurrent move intact. Archiving changes a Boolean register, so edits to a hidden card become visible when it is restored. Cards within a column sort by creation order, newest first.

### Resolving a conflict

Choosing a title records a new write on A after reconnection. Its context covers both competing titles. They disappear from the active register and remain in the operation history. The choice is an operation even when it keeps the displayed default.

A third writer may have produced another title that neither replica has seen. Importing it can reopen the conflict. [The test suite](../src/crdt.test.ts) covers this case.

## Transport and convergence

| Action | State transition |
| --- | --- |
| Pause sync | Keep both logs and stop forwarding new edits. |
| Send next | Add the first missing operation to the other log. |
| Reconnect | Set both logs to the union, then share each subsequent edit. |
| Test duplicate | Send a known operation again. Set membership stays unchanged. |
| Import | Validate the entire file before joining it to the chosen log. Connected replicas share the result. |

For compatible histories, set union is associative, commutative and idempotent. Once both replicas receive the same operations, their sets are equal. Grouping, causal comparisons and tie-breaking are deterministic functions of that set. The resulting cards, conflicts and visible defaults therefore agree.

This gives convergence **after delivery**. A permanently disconnected replica can stay behind indefinitely. The permutation tests exercise projections on incomplete and reordered histories. An imported file has a stricter contract and must carry all its dependencies.

## Persistence and limits

[The storage layer](../src/storage.ts) validates field types, creation records, writer sequences, dependencies, transitive context and clock consistency. It accepts versioned JSON bundles. Browser storage holds both full logs in a single entry. A second tab may detect a concurrent save and stop writing, but local storage provides no compare-and-swap transaction. Use one active tab.

Sorting `n` operations costs O(n log n). A field’s concurrent frontier contains at most one write per writer. With a fixed number of fields and `w` writers, scanning the sorted log costs O(nw). Validating vector dependencies can cost O(nw²). The app caps histories at 1,200 operations and 64 writers to bound both work and storage.

There is no history compaction. Removing old operations safely would require a policy for offline replicas, such as acknowledged checkpoints and explicit retirement of old writers. The production service worker caches only the built application files. User histories stay in local storage and the JSON files the user exports.
