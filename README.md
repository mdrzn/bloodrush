# Seat 81B

Eight agents try to book the last seat on a flight from Rome to Miami. All eight get a boarding pass. Which event would you change?

**[Try the simulator](https://mdrzn.github.io/seat81b/)** · [Watch the demo](https://github.com/mdrzn/seat81b/releases/latest/download/seat81b.mp4) · [See the critical moment](https://mdrzn.github.io/seat81b/#order=1&step=8&fix=0)

[![Seat 81B showing eight confirmed boarding passes for one seat](docs/preview.png)](https://mdrzn.github.io/seat81b/)

The simulator runs locally in the browser. [Blood](https://github.com/anomalyco/blood) handles the booking rules, counts the schedules, selects the event order and computes the state of every ticket. The same code runs natively and as WebAssembly. A small JavaScript client draws the results and handles the controls. No backend, account or live AI service is involved.

## Try it

1. **Replay** the worst case. Pause at step 8, when every agent has seen a free seat.
2. Scrub to step 10. Two agents now hold passes for seat 81B. **Apply atomic fix** to see how the same events play out with a different rule.
3. **Shuffle** the schedule or choose a specific order by number. The link button copies the exact order, playback position and policy.

In the buggy version, an agent trusts an earlier availability check. The fix checks and claims the seat in one indivisible operation. The initial read still happens in both versions, so the two replays use identical schedules.

## Reproduce the race in SQLite

Run the [database example](examples/sqlite.mjs) with Node.js 22.13+ and no dependencies. It creates a fresh in-memory SQLite database per run. It issues eight passes with a stale check and one with a conditional update for order #1. The serial order issues one in both cases.

```sh
node examples/sqlite.mjs
node examples/sqlite.mjs 47123899723
```

[Replay order #47,123,899,723 in the browser](https://mdrzn.github.io/seat81b/#order=47123899723&step=16&fix=0). You should see seven passes, then one after the fix. In SQLite the fix is to run `UPDATE seats SET holder = ? WHERE id = '81B' AND holder IS NULL` and issue a pass only when exactly one row changed, in the same transaction.

### Test your own code

The [Node adapter](schedule.mjs) calls the same Blood WebAssembly module as the browser. Pass it two functions that operate on a **fresh, isolated test fixture** with a single available item. They may be asynchronous. For example, adapt a coupon redemption service like this.

```js
import assert from 'node:assert/strict';
import { replayOrder } from './schedule.mjs';

const attempts = await replayOrder(1, {
  check: agent => coupons.available('LAST', agent),
  attempt: (agent, sawAvailable) => coupons.redeem('LAST', agent, sawAvailable)
});
assert.equal(attempts.filter(x => x.result === true).length, 1);
```

The example assumes `redeem` returns a boolean. Each agent checks exactly once and then attempts once, receiving its earlier result. Each callback finishes before the next begins. This makes an interleaving deterministic without sleeps or parallel threads. A service must expose those two boundaries. This cannot see inside a single opaque HTTP request, test isolation between concurrent database connections, or guarantee production correctness. In a real system, also enforce the booking invariant at the storage layer.

## The math

Each of the eight distinct agents performs exactly two actions, a check followed by a booking attempt. A declined request still takes its second turn. The seat starts free. There are no cancellations, failures or retries.

Of the 16! ways to order the events, each check-before-book constraint halves the count. That leaves **16! / 2⁸ = 81,729,648,000 schedules**.

In the buggy model, a schedule is safe only when the first agent also takes the second turn. Otherwise a second agent sees the free seat too. Pairing the first check with its booking leaves seven agents to schedule, giving 8 × 14! / 2⁷ safe orders.

| Booking rule | Distinct states | Schedules with multiple passes |
| --- | ---: | ---: |
| Trust the first check | 339 | 76,281,004,800 |
| Check and claim atomically | 129 | 0 |

[The counter](main.blood) groups agents by what they can do next. A state stores how many agents haven't checked, how many saw the seat free, how many saw it taken, and how many passes have been issued. If five agents could take the same step, the search counts that branch five times but computes its remaining schedules only once. The figures include terminal states.

[The replay engine](replay.blood) can jump to any schedule without storing a list. A given agent starts a fraction of the remaining orders equal to its remaining actions divided by the total actions left. The engine uses those block sizes to recover the next event from the order number. The UI numbers schedules from 1. The WebAssembly API starts at 0.

These counts describe the finite model. They do not predict the odds of a double booking in a real system.

## Run locally

Serve the checked-in site with any static HTTP server. With Python 3, run this from the repository root and open [localhost:8080](http://127.0.0.1:8080).

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory docs
```

The [WebAssembly checks](tests/wasm.mjs) require only Node.js 20 or newer. They compare the totals with an independent formula and reconstruct over a thousand schedule numbers from every replay step under both policies.

```sh
node tests/wasm.mjs
node tests/schedule.mjs
```

## Build from Blood

The project pins [Blood 0.0.24](https://github.com/anomalyco/blood/releases/tag/v0.0.24). The build was tested on Linux x86-64 with Clang 19 and LLD 19. Set `BLOOD_CC` and `BLOOD_WASM_LD` if the executables are versioned or outside your PATH. For example, on Ubuntu with the versioned LLVM packages installed, run the following in a shell with Blood on PATH.

```sh
export BLOOD_CC="$(command -v clang-19)"
export BLOOD_WASM_LD="$(command -v wasm-ld-19)"
blood test
blood run
make
```

`make` rebuilds the browser module, checks and lints the Blood source, and runs both test suites. To build just the module, use `make wasm`. GitHub Pages serves the static files in [docs](docs) directly.

## Credits

The compiled module includes code from the Blood runtime and standard library, [copyright Anomaly](docs/blood-LICENSE.txt). The interface uses [Space Grotesk](docs/fonts/spacegrotesk-OFL.txt), [Barlow Condensed](docs/fonts/barlowcondensed-OFL.txt) and [IBM Plex Mono](docs/fonts/ibmplexmono-OFL.txt) from Google Fonts.
