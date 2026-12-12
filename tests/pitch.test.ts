import { test } from "node:test";
import { strict as assert } from "node:assert";
import { centsBetween, frequencyToMidi, midiToFrequency, noteName, parseNote } from "../src/notes.ts";
import { PitchDetector } from "../src/pitch.ts";

const A4 = 440;

function near(actual: number, expected: number, tolerance: number, message?: string) {
	assert.ok(Math.abs(actual - expected) <= tolerance, message ?? `expected ${expected} ± ${tolerance}, got ${actual}`);
}

test("midiToFrequency: A4 is the reference pitch and octaves double", () => {
	assert.equal(midiToFrequency(69, A4), 440);
	assert.equal(midiToFrequency(57, A4), 220);
	assert.equal(midiToFrequency(81, A4), 880);
	near(midiToFrequency(28, A4), 41.2034, 0.0001); // E1
	near(midiToFrequency(60, A4), 261.6256, 0.0001); // middle C
	assert.equal(midiToFrequency(69, 442), 442);
});

test("frequencyToMidi is the inverse of midiToFrequency", () => {
	for (const midi of [0, 28, 45, 60, 69, 76.5, 100, 127]) {
		near(frequencyToMidi(midiToFrequency(midi, A4), A4), midi, 1e-9);
	}
	near(frequencyToMidi(440 * Math.pow(2, 10 / 1200), A4), 69.1, 1e-9);
});

test("centsBetween", () => {
	assert.equal(centsBetween(440, 440), 0);
	near(centsBetween(880, 440), 1200, 1e-9);
	near(centsBetween(220, 440), -1200, 1e-9);
	near(centsBetween(440 * Math.pow(2, 1 / 12), 440), 100, 1e-9);
	near(centsBetween(441, 440), 3.93, 0.01);
});

test("noteName rounds to the nearest note and handles octave boundaries", () => {
	assert.deepEqual(noteName(69), { name: "A", octave: 4 });
	assert.deepEqual(noteName(69.4), { name: "A", octave: 4 });
	assert.deepEqual(noteName(69.6), { name: "A♯", octave: 4 });
	assert.deepEqual(noteName(60), { name: "C", octave: 4 });
	assert.deepEqual(noteName(59), { name: "B", octave: 3 });
	assert.deepEqual(noteName(28), { name: "E", octave: 1 });
	assert.deepEqual(noteName(0), { name: "C", octave: -1 });
});

test("parseNote reads scientific pitch notation", () => {
	assert.equal(parseNote("E1"), 28);
	assert.equal(parseNote("E2"), 40);
	assert.equal(parseNote("F#3"), 54);
	assert.equal(parseNote("F♯3"), 54);
	assert.equal(parseNote("Bb4"), 70);
	assert.equal(parseNote("B♭4"), 70);
	assert.equal(parseNote("A4"), 69);
	assert.equal(parseNote("C-1"), 0);
});

test("parseNote rejects invalid input", () => {
	for (const bad of ["", "H2", "E", "e2", "E#", "Ebb2", "E22", "E 2", "A4 "]) {
		assert.throws(() => parseNote(bad), /Invalid note/, `should reject "${bad}"`);
	}
});

const SAMPLE_RATE = 48000;
const FRAME = 4096;
const RANGE = { minFrequency: 30, maxFrequency: 2000 };

/** A fundamental with its 2nd and 3rd harmonics, roughly like a plucked or bowed string. */
function harmonicFrame(frequency: number): Float32Array {
	const frame = new Float32Array(FRAME);
	for (let i = 0; i < FRAME; i++) {
		const t = i / SAMPLE_RATE;
		frame[i] =
			0.5 * Math.sin(2 * Math.PI * frequency * t) +
			0.25 * Math.sin(2 * Math.PI * 2 * frequency * t + 0.3) +
			0.15 * Math.sin(2 * Math.PI * 3 * frequency * t + 0.7);
	}
	return frame;
}

for (const frequency of [41.2, 55, 98, 440, 1318.5]) {
	test(`PitchDetector finds ${frequency} Hz within 1 cent`, () => {
		const detector = new PitchDetector(FRAME, SAMPLE_RATE);
		const result = detector.detect(harmonicFrame(frequency), RANGE);
		if (!result) return assert.fail("expected a pitch, got null");
		near(centsBetween(result.frequency, frequency), 0, 1, `${frequency} Hz detected as ${result.frequency} Hz`);
		assert.ok(result.clarity > 0.9, `clarity ${result.clarity} should be above 0.9`);
	});
}

test("PitchDetector returns null for silence", () => {
	const detector = new PitchDetector(FRAME, SAMPLE_RATE);
	assert.equal(detector.detect(new Float32Array(FRAME), RANGE), null);
});
