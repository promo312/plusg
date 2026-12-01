// Dev only: writes fixtures/sample.cdg from fixtures/sample.cues.json. Run: npm run cdg:sample [-- Night|Paper]
import { readFileSync, writeFileSync } from "node:fs";
import { cuesFromInput } from "../src/shared/lyrics.ts";
import { encodeCdg } from "../src/shared/cdg/encode.ts";
import { presetByName } from "../src/shared/cdg/palette.ts";

const cuesJson = JSON.parse(readFileSync("fixtures/sample.cues.json", "utf8"));
const oracle = JSON.parse(readFileSync("fixtures/sample.oracle.json", "utf8")) as { durationSec: number };
const cues = cuesFromInput(cuesJson, oracle.durationSec);
const bytes = encodeCdg(cues, oracle.durationSec, { preset: presetByName(process.argv[2] ?? "Night") });
writeFileSync("fixtures/sample.cdg", bytes);
console.log(`fixtures/sample.cdg: ${bytes.length} bytes, ${bytes.length / 24} packets, ${cues.length} cues`);
