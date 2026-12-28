# MergeBoard

[Open the live board](https://rnva822-alt.github.io/mergeboard/) · [Read the merge algorithm](docs/architecture.md)

Maya marks **Test checkout** as high priority while Leo moves it to **Done**. Both are offline. Those edits fit together. They also give another card two different titles. Which one should the board show when they reconnect?

MergeBoard lets you work on both copies, deliver edits one at a time and inspect the decision for each field. It runs in the browser with React and TypeScript.

![Two independent boards with competing titles, two pending edits per side and a preview of the merged result](docs/board.png)

## Try the merge

The first visit opens a split board with five shared cards and four independent edits.

1. Click **Send next** under Maya’s board. Only one operation crosses to Leo. Check the operation log to see which copy has each edit.
2. Click **Reconnect & merge**. Both boards now have nine unique operations. **Test checkout** is done and high priority on both.
3. In **Merge result**, compare the titles. Both edits have logical time 6, so the writer ID breaks the tie. Leo’s title appears on both boards. Choose Maya’s alternative to record a tenth operation that resolves the conflict.
4. Click **Test duplicate**. The receiving replica recognizes the operation ID. The log count stays at ten.

**Play demo** walks through the same example in a separate workspace. Exit at any time to return to your cards.

## Make your own changes

Pause sync and edit either copy. Click a card to change its title, priority or column. You can also drag cards between columns within one replica. Archive a card to hide it and use the archive button beside **Add card** to restore it.

Use **one active tab** per browser profile. Both copies and their connection state share a local storage entry. When the app sees a write from another tab, it warns you and keeps subsequent edits in memory. Simultaneous tabs can race. Export both replicas before closing a tab that reports a storage problem.

For collaboration across devices, exchange files through **Transfer edits**. Each JSON file contains one replica’s entire operation history, including archived cards and previous titles. Choose **Import** to preview each affected card, including competing values that would stay hidden behind a default. Use **Back** to discard the preview or the **Apply** button to add the missing operations. An unchanged file reports zero new edits. Only accept files from trusted collaborators.

### Preview a merge without committing

On a fresh board with sync paused, export Maya’s JSON and select it with Leo’s **Import** button. The [import preview](docs/import.png) shows two new edits, five known operations and one new title conflict. Leo’s title stays visible while Maya’s version becomes an alternative. The checkout priority changes to High. Closing the preview leaves both histories untouched.

## Run locally

Use Node.js 24 and npm. No database, API keys or environment variables are required.

```sh
npm ci
npm run dev
```

For the production build and an offline reload check, run the following commands.

```sh
npm test
npm run build
npm run preview
```

Open the preview URL once while online. After its service worker activates, turn off the network in DevTools and reload. The production build caches its own interface and fonts. Browsers can evict cached data. Keep an export of any work you need to preserve.

GitHub Actions runs the test suite and production build. Vite uses relative asset paths so the contents of `dist/` can be served from a GitHub Pages project directory over HTTPS.

## What the tests establish

The [merge tests](src/crdt.test.ts) deliver five operations in all 120 orders with every packet duplicated. A second case tries all 720 orders of six operations, including delivery of the conflict resolution before either edit it supersedes. The [storage tests](src/storage.test.ts) cover round trips, invalid clocks, missing dependencies and malformed records.

These are exhaustive checks of small histories. The [architecture notes](docs/architecture.md) explain the general convergence argument and its assumptions.

## Boundaries

- The connection between the two panels is simulated. There is no background network sync, shared server or account system.
- The operation log grows with every edit. A workspace accepts 1,200 distinct operations and 64 writer IDs. Each page load creates fresh IDs for the replicas you edit. Each import is limited to 4 MiB.
- The board merges whole field values. Two writers editing a title can choose either version or type a new one. There is no character-level merge.
- File validation checks consistency. A writer ID does not authenticate a person.

Bundled dependency licenses are listed in [third-party notices](public/third-party-notices.txt).
