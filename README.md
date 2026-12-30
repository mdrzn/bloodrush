[![Bloodrush displaying the event order that led to seven successful claims on seat 81B](docs/preview.png)](https://mdrzn.github.io/bloodrush/)

# <a href="https://github.com/mdrzn/bloodrush/releases"><img align="right" height="20" src="https://img.shields.io/github/downloads/mdrzn/bloodrush/total?color=2ea44f" alt="Release downloads"></a> <a href="README.it.md" title="Italiano"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ee-1f1f9.png?v8" alt="IT"></a><a href="README.md" title="English"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ec-1f1e7.png?v8" alt="EN"></a>&nbsp; Bloodrush

[![BloodPkg](https://bloodpkg.org/badge/mdrzn/bloodrush.svg)](https://bloodpkg.org/pkg/mdrzn/bloodrush/)

When a test fails because two requests both claimed the last item in stock, how do you get them to do it again? Bloodrush encodes the order of their checks and writes as a number. Save that number and the request count in your test and you can replay the same sequence after changing your code.

The [Blood library](lib/schedule.blood) generates the event order. Your test supplies the operations and checks the result. The [Node.js adapter](schedule.mjs) and [browser viewer](https://mdrzn.github.io/bloodrush/) run the same scheduler compiled to WebAssembly.

## Reproduce a race in SQLite

[Inspect order 47,123,899,723](https://mdrzn.github.io/bloodrush/#order=47123899723&step=16&fix=0) or [watch the video](https://github.com/mdrzn/bloodrush/releases/download/v0.2.1/bloodrush.mp4). In this example, seven of the eight requests see seat 81B as available before the first write. The remaining request sees that the seat is taken.

To run the same order against SQLite, use Node.js 22.13 or newer. The checkout includes the compiled module.

```sh
git clone https://github.com/mdrzn/bloodrush.git
cd bloodrush
node examples/encode.mjs examples/trace.json
node examples/sqlite.mjs 47123899723 8
```

The first command after checkout converts [the event log](examples/trace.json) to the number used by the second. The [SQLite example](examples/sqlite.mjs) creates a fresh in-memory database for each booking rule and checks the rows it wrote.

```text
Order #47123899723 with 8 agents
  Stale check    7 issued  (holder IDs 6, 1, 7, 8, 2, 4, 5)
  Atomic update  1 issued  (holder ID 6)
```

The first version writes the reservation whenever a request remembers an empty seat. The second runs `UPDATE seats SET holder = ? WHERE id = '81B' AND holder IS NULL` and issues a pass in the same transaction only if the update changed one row.

## Use with Blood

Add Bloodrush to a project with [Blood 0.0.24](https://github.com/anomalyco/blood/releases/tag/v0.0.24). The library has no package dependencies, FFI or host capabilities.

```sh
blood pkg add github:mdrzn/bloodrush@v0.2.1 --path=lib --name=bloodrush --test
```

This example tries every order in which three customers can redeem a single coupon. Replace the two branches with your own read and write operations, resetting the fixture for each order.

```blood
namespace coupons

test "redeeming the last coupon issues exactly one discount" {
    let total = bloodrush.count(3)?
    for order in 1..=total {
        let events = bloodrush.schedule(3, order)?
        let seen = Vec.filled<bool>(3, false)
        let issued = 0u64
        for e in events {
            let i = e.agent - 1
            if e.action is .Check {
                seen[i] = issued == 0
            } else if seen[i] && issued == 0 {
                issued += 1
            }
        }
        assert issued == 1
    }
}
```

The [coupon test](examples/coupons/coupon_tests.blood) also runs the version that trusts each customer's earlier check. It issues multiple discounts in 72 of 90 schedules. From the repository root, run `blood test examples/coupons/coupon_tests.blood`.

| Blood API | Result |
| --- | --- |
| `bloodrush.count(n)?` | Number of valid schedules for 1 to 10 requests |
| `bloodrush.schedule(n, order)?` | A `Vec<bloodrush.Event>` of exactly `2 * n` events |
| `bloodrush.order_of(n, events)?` | The number that reproduces a complete sequence of events |

Request IDs and order numbers start at 1. Each event has an `agent: u64` and an `action` of `.Check` or `.Attempt`. The library reports invalid inputs through `bloodrush.Error` with `.BadAgentCount`, `.BadOrder` or `.BadTrace`. Save **both** the request count and order number when you find a failing case.

## Use with Node.js

Install the adapter from the GitHub tag with Node.js 20 or newer. It includes TypeScript declarations.

```sh
npm install github:mdrzn/bloodrush#v0.2.1
```

For example, replay two requests competing for the last unit of stock. In this order both read before either writes, and request 2 acts first.

```js
import assert from 'node:assert/strict';
import { replayOrder } from 'bloodrush';

let stock = 1;
const attempts = await replayOrder(2, {
  agents: 2,
  check: () => stock > 0,
  attempt: (agent, sawStock) => {
    if (!sawStock || stock === 0) return false;
    stock--;
    return true;
  }
});
assert.deepEqual(attempts.map(x => [x.agent, x.result]), [[2, true], [1, false]]);
```

Each `attempt` receives the value its own `check` returned. Return an immutable snapshot if the state can change. Both callbacks may be async. The runner awaits each one, stops on the first error and returns `{ step, agent, result }` records in attempt order. The default agent count is 8.

The adapter also exports `count(n)`, `schedule(n, order)` and `orderOf(n, events)`. The viewer’s **Import trace** control and the Node adapter accept the same JSON format. This log corresponds to `schedule(2, 2)`.

```json
[
  { "agent": 1, "action": "check" },
  { "agent": 2, "action": "check" },
  { "agent": 2, "action": "attempt" },
  { "agent": 1, "action": "attempt" }
]
```

## Choosing schedules

Each request must check once and then attempt once, even when the attempt is declined. A complete log needs consecutive IDs from 1 through `n`. The viewer applies the order to the booking example. Use the library to test the rules of your own application.

For `n` requests there are `(2n)! / 2ⁿ` valid orders. Try them all for small cases. Four requests give 2,520 orders, while eight give 81,729,648,000. For larger tests, start with order 1, where every check happens before any attempt. The last order runs requests one at a time. Include the exact orders of previous failures in your regression suite.

The scheduler selects an order directly. If a request has `k` actions left out of `r` remaining events, it starts `k/r` of the remaining schedules. Bloodrush uses those block sizes to skip entire groups until it finds the next event. It considers checks first and then attempts, each by increasing request ID. The inverse operation adds up the sizes of skipped groups to recover the order number.

Bloodrush controls the order **between** the callbacks you expose. It cannot interrupt a callback, reproduce thread timing or check database isolation across simultaneous connections. The [booking counter](examples/booking/main.blood) groups equivalent states to count overbookings for that specific model. The frequency of those orders in production depends on your workload.

## Build and test

The workspace pins Blood 0.0.24. We tested the build on Linux x86-64 with Clang 19 and LLD 19. Set `BLOOD_CC` and `BLOOD_WASM_LD` when the tools have versioned names or live outside your PATH.

```sh
blood test
blood run booking.main
make
```

`make` rebuilds [the WebAssembly module](docs/bloodrush.wasm), checks and lints the workspace and runs the Blood and Node tests. To test the checked-in module directly, run `npm test`. The [tests](tests) check the order numbers and event sequences independently of the booking outcomes. Run `make serve` with Python 3 to open the viewer at [localhost:8080](http://127.0.0.1:8080/).

The module contains code from the Blood runtime and standard library, [copyright Anomaly](docs/blood-LICENSE.txt). Font licenses are included [with the fonts](docs/fonts).

## License

Bloodrush is available under the [MIT License](LICENSE), copyright © 2026 mdrzn. The bundled Blood runtime and fonts retain their respective licenses.
