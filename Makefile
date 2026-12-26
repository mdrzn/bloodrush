.PHONY: all test wasm serve

all: wasm test

wasm:
	blood build seat81b.frame --target wasm32-unknown-unknown --emit cdylib --opt z -o docs/seat81b.wasm
	chmod 644 docs/seat81b.wasm

test:
	blood check
	blood lint
	blood test
	node tests/wasm.mjs
	node tests/schedule.mjs

serve:
	python3 -m http.server 8080 --bind 127.0.0.1 --directory docs
