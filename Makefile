.PHONY: all test wasm serve

all: wasm test

wasm:
	blood build booking.booking_frame --target wasm32-unknown-unknown --emit cdylib --opt z -o docs/bloodrush.wasm
	chmod 644 docs/bloodrush.wasm

test:
	blood check
	blood lint
	blood test
	node tests/wasm.mjs
	node tests/schedule.mjs

serve:
	python3 -m http.server 8080 --bind 127.0.0.1 --directory docs
