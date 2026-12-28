[![Bloodrush displaying the event order that led to seven successful claims on seat 81B](docs/preview.png)](https://mdrzn.github.io/bloodrush/)

# <a href="https://github.com/mdrzn/bloodrush/releases"><img align="right" height="20" src="https://img.shields.io/github/downloads/mdrzn/bloodrush/total?color=2ea44f" alt="Download delle release"></a> <a href="README.it.md" title="Italiano"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ee-1f1f9.png?v8" alt="IT"></a><a href="README.md" title="English"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ec-1f1e7.png?v8" alt="EN"></a>&nbsp; Bloodrush

Un test fallisce perché due richieste hanno prenotato entrambe l’ultimo articolo disponibile. Come riproduci l’errore? Bloodrush codifica in un numero l’ordine delle verifiche e delle scritture. Salva nel test quel numero e il numero di richieste per ripetere la stessa sequenza dopo aver modificato il codice.

La [libreria Blood](lib/schedule.blood) genera l’ordine degli eventi. Il test esegue le operazioni e controlla il risultato. L’[adattatore per Node.js](schedule.mjs) e il [visualizzatore per browser](https://mdrzn.github.io/bloodrush/) usano lo stesso scheduler compilato in WebAssembly.

## Riprodurre una race condition con SQLite

[Ispeziona l'ordine 47,123,899,723](https://mdrzn.github.io/bloodrush/#order=47123899723&step=16&fix=0) o [guarda il video](https://github.com/mdrzn/bloodrush/releases/download/v0.2.1/bloodrush.mp4). In questo esempio, sette delle otto richieste vedono la poltrona 81B come disponibile prima della prima scrittura. L'unica richiesta rimanente vede che la poltrona è occupata.

Per eseguire la stessa sequenza con SQLite usa Node.js 22.13 o successivo. Il repository include il modulo compilato.

```sh
git clone https://github.com/mdrzn/bloodrush.git
cd bloodrush
node examples/encode.mjs examples/trace.json
node examples/sqlite.mjs 47123899723 8
```

Il primo comando dopo il checkout converte [il registro degli eventi](examples/trace.json) nel numero usato dal secondo. L’[esempio con SQLite](examples/sqlite.mjs) crea ogni volta un nuovo database in memoria per ciascuna regola di prenotazione e verifica le righe scritte.

```text
Order #47123899723 with 8 agents
  Stale check    7 issued  (holder IDs 6, 1, 7, 8, 2, 4, 5)
  Atomic update  1 issued  (holder ID 6)
```

La prima versione registra la prenotazione se la richiesta aveva visto un posto libero. La seconda esegue `UPDATE seats SET holder = ? WHERE id = '81B' AND holder IS NULL` ed emette un biglietto nella stessa transazione solo se l’aggiornamento ha modificato una riga.

## Usa con Blood

Aggiungi Bloodrush a un progetto con [Blood 0.0.24](https://github.com/anomalyco/blood/releases/tag/v0.0.24). La libreria non ha dipendenze del pacchetto, FFI o capacità dell'host.

```sh
blood pkg add github:mdrzn/bloodrush@v0.2.1 --path=lib --name=bloodrush --test
```

Questo esempio prova ogni ordine in cui tre clienti possono riscattare un singolo coupon. Sostituisci le due ramificazioni con le tue proprie operazioni di lettura e scrittura, resettando il fixture per ogni ordine.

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

Il [test dei coupon](examples/coupons/coupon_tests.blood) prova anche la versione che si fida della verifica precedente di ciascun cliente. Assegna più sconti in 72 sequenze su 90. Dalla radice del repository esegui `blood test examples/coupons/coupon_tests.blood`.

| Blood API | Risultato |
| --- | --- |
| `bloodrush.count(n)?` | Numero di sequenze valide da 1 a 10 richieste |
| `bloodrush.schedule(n, order)?` | Un `Vec<bloodrush.Event>` con esattamente `2 * n` eventi |
| `bloodrush.order_of(n, events)?` | Il numero che riproduce una sequenza completa di eventi |

Gli ID delle richieste e i numeri d’ordine partono da 1. Ogni evento ha un campo `agent: u64` e un campo `action` che vale `.Check` o `.Attempt`. La libreria segnala gli input non validi tramite `bloodrush.Error` con `.BadAgentCount`, `.BadOrder` o `.BadTrace`. Quando trovi un errore salva **entrambi i valori**, il numero di richieste e il numero d’ordine.

## Usa con Node.js

Installa l'adattatore dal tag GitHub con Node.js 20 o versioni successive. Include le dichiarazioni TypeScript.

```sh
npm install github:mdrzn/bloodrush#v0.2.1
```

Ad esempio, riproduci due richieste in competizione per l’ultima unità disponibile. Entrambe leggono prima che avvenga una scrittura. La richiesta 2 agisce per prima.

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

Ogni `attempt` riceve il valore restituito dal proprio `check`. Restituisci una snapshot immutabile se lo stato può cambiare. Entrambe le callback possono essere asincrone. Il runner attende ciascuna, si ferma al primo errore e restituisce `{ step, agent, result }` registri nell'ordine di tentativo. Il conteggio agente predefinito è 8.

L'adattatore esporta anche `count(n)`, `schedule(n, order)` e `orderOf(n, events)`. Il controllo **Import trace** del visualizzatore e l'adattatore Node accettano lo stesso formato JSON. Questo log corrisponde a `schedule(2, 2)`.

```json
[
  { "agent": 1, "action": "check" },
  { "agent": 2, "action": "check" },
  { "agent": 2, "action": "attempt" },
  { "agent": 1, "action": "attempt" }
]
```

## Scelta delle sequenze

Ogni richiesta deve controllare una volta e poi tentare una volta, anche quando il tentativo viene rifiutato. Un log completo richiede ID consecutivi da 1 fino a `n`. Il visualizzatore applica l'ordine all'esempio di prenotazione. Usa la libreria per testare le regole della tua applicazione.

Per `n` richieste esistono `(2n)! / 2ⁿ` ordini validi. Provali tutti per i casi piccoli. Quattro richieste producono 2.520 ordini e otto ne producono 81.729.648.000. Per i test più grandi inizia dall’ordine 1, con tutte le verifiche prima di qualsiasi tentativo. L’ultimo ordine esegue una richiesta alla volta. Includi nei test di regressione le sequenze esatte che hanno causato errori in passato.

Lo scheduler seleziona direttamente un ordine. Se una richiesta ha ancora `k` azioni da eseguire su `r` eventi rimanenti, la frazione di sequenze che iniziano con quella richiesta è `k/r`. Bloodrush usa la dimensione di questi blocchi per saltare interi gruppi fino all’evento successivo. Considera prima le verifiche e poi i tentativi, in entrambi i casi per ID crescente. L’operazione inversa somma le dimensioni dei gruppi saltati per ricavare il numero d’ordine.

Bloodrush controlla l'ordine **tra** le callback che esponi. Non può interrompere una callback, riprodurre il timing dei thread o verificare l'isolamento del database tra connessioni simultanee. Il [contatore prenotazioni](examples/booking/main.blood) raggruppa stati equivalenti per contare le sovrapprenotazioni per quel modello specifico. La frequenza di tali ordini in produzione dipende dal tuo carico di lavoro.

## Compilazione e test

Il progetto usa Blood 0.0.24. La compilazione è stata verificata su Linux x86-64 con Clang 19 e LLD 19. Imposta `BLOOD_CC` e `BLOOD_WASM_LD` se i nomi degli strumenti includono la versione o se i programmi non si trovano nel PATH.

```sh
blood test
blood run booking.main
make
```

`make` ricostruisce [il modulo WebAssembly](docs/bloodrush.wasm), controlla e linta lo spazio di lavoro ed esegue i test Blood e Node. Per testare il modulo caricato direttamente, esegui `npm test`. I [test](tests) verificano i numeri d'ordine e le sequenze degli eventi indipendentemente dagli esiti delle prenotazioni. Esegui `make serve` con Python 3 per aprire il visualizzatore su [localhost:8080](http://127.0.0.1:8080/).

Il modulo contiene codice dal runtime Blood e dalla libreria standard, [copyright Anomaly](docs/blood-LICENSE.txt). Le licenze dei font sono incluse [con i font](docs/fonts).

## Licenza

Bloodrush è disponibile sotto la [MIT License](LICENSE), copyright © 2026 mdrzn. Il runtime Blood incorporato e i font mantengono le rispettive licenze.
