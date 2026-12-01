# How we used Kiro

PlusG was built over three sessions with Kiro CLI (kiro-cli 3.5, `chat --no-interactive`, one new chat per turn), driven by an operator. Everything below is in `docs/kiro-log.md`.

## Specs, not vibe coding

We wrote the spec first: a root EARS spec plus three focused specs (score rubric, lyric timing, disc and one-sheet). The code followed task by task (T1 to T14), and each task cites requirement IDs.

Writing EARS requirements caught a design hole before any code existed. "Silence trim", "loudness fix" and "score" were not tied together. R2.5 now says fixed audio is re-measured and the score comes from that measurement. The same pass showed the category "Length and structure" could not show a measured number without section detection, so it became "Length and ending", with the reason written in the spec.

Tests then corrected the spec. It said clipped means a sample at or above 1.0, which a 16-bit decode never reaches on the positive side. The threshold is now 32767/32768. A fixture score test showed the cut fixture ends at -31.6 dBFS, so the -30 dBFS cut threshold could not work. It is now -40 dBFS.

## Steering

Steering files hold the product purpose, stack rules (no server, TypeScript strict, ffmpeg for development only), audio rules, UI tone and the contest eligibility constraints. The first Kiro pass built an Express server with Docker config because nothing yet ruled it out. It cost 3.68 credits and we threw it away. After the static, browser-only rule went into steering and the spec, the rewrite removed all server code, and later turns stayed inside it.

## Property based tests

Properties (fast-check) name the requirement they come from. P1 and P2 (score is an integer 0 to 100, a category cannot exceed its weight) passed from the start. P6 caught a real defect in T7: on audio shorter than 400 ms no loudness block passes the gate, so the computed gain could push the true peak above the ceiling. Gain is now never positive in that case and is capped.

## Oracles from outside the code

We checked our work against ffmpeg, a tool we did not write. The JavaScript loudness meter matches `ebur128` within 0.1 LU and 0.3 dB on nine generated fixtures (worst gaps 0.006 LU and 0.046 dB). For CD+G, the operator decoded `sample.cdg` with ffmpeg's cdgraphics decoder and saw missing characters. That report came from the frame sampling method, since ffmpeg emits a frame only when a packet changes the picture. The oracle test written in response found a real bug: Border Preset was sent before Memory Preset, and Memory Preset fills the whole frame, so other decoders lost the border colour while ours hid it. After the fix our decoder matches ffmpeg pixel for pixel on four cue lists.

## End to end check

The T13 e2e (headless Chrome, same-origin requests only, no console errors) found the Lyrics panel rendering twice after an earlier fix, caused by a shared React key. Unit tests had not shown it.

## MCP

`.kiro/settings/mcp.json` configures a local server, `plusg-audio`, with `probe_audio` and `measure_loudness`, as a development tool around ffmpeg. The log does not record a turn where an MCP tool call changed a result, so we count it as configured, not shown to matter.

## Hooks

Three hooks are defined: keep `.kiro` out of `.gitignore`, lint and typecheck after UI edits, and run tests after edits to shared code. None fired. Hooks run in the IDE and every session used the CLI.

## Custom agents

Three agents exist in `.kiro/agents` (A&R rubric, lyric sync, one-sheet and UI). They were not selected with `--agent` in session 3, and the log shows no earlier use. They are configured and not exercised.

## CLI versus IDE

All work ran in the CLI, one chat per turn, so each turn started from the repo and the specs, not from chat memory. That made the written spec the shared memory. Credits used through session 3 turn 7: 53.46 of 4000.
