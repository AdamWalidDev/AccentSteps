import {test} from "node:test";
import assert from "node:assert/strict";
import {passages} from "../src/features/practice/passage.ts";
import {splitPassage} from "../src/features/practice/focusWord.ts";
import {listeningTargets} from "../src/features/practice/listening.ts";
import {exampleCue} from "../src/features/practice/listeningCue.ts";

test("every passage word has a matching example, short phrase and standalone listening cue", () => {
    for (const passage of passages) {
        const parts = splitPassage(passage.text);
        const targets = listeningTargets(passage, parts);
        assert.equal(targets.size, passage.exampleWords.length);
        for (const [position, [text, start, end]] of passage.exampleWords.entries()) {
            const index = position * 2;
            const target = targets.get(index);
            assert.equal(parts[index], text);
            assert.deepEqual(target.word, {startMs: start, durationMs: end - start});
            assert.doesNotMatch(exampleCue(text), /take|score|made a mistake/i);
            const {first, last, startMs, durationMs} = target.phrase;
            assert.ok(first <= index && last >= index && last > first, text);
            assert.ok(startMs <= start && startMs + durationMs >= end);
            assert.doesNotMatch(parts.slice(first, last + 1).join(""), /[.!?]/);
        }
    }
});

test("Thursday has its own clip inside ‘for Thursday afternoon’ and repeated words keep their occurrences", () => {
    const passage = passages.find(p => p.title === "Making an appointment");
    const parts = splitPassage(passage.text);
    const targets = listeningTargets(passage, parts);
    const {word, phrase} = targets.get(parts.indexOf("Thursday"));
    assert.deepEqual(word, {startMs: 2585, durationMs: 575});
    assert.equal(parts.slice(phrase.first, phrase.last + 1).join(""), "for Thursday afternoon");
    assert.equal(phrase.startMs, 2380);
    assert.equal(phrase.durationMs, 1500);
    const first = targets.get(parts.indexOf("I"));
    const last = targets.get(parts.lastIndexOf("I"));
    assert.equal(first.word.startMs, 810);
    assert.equal(last.word.startMs, 7490);
    assert.notEqual(first.phrase.first, last.phrase.first);
});

test("misaligned and invalid timings never play a neighbouring word or span a missing clip", () => {
    const passage = passages[0];
    const parts = splitPassage(passage.text);
    for (const entry of [["wrong", 555, 1135], ["rainy", 555, 550], ["rainy", NaN, 1135], undefined]) {
        const exampleWords = passage.exampleWords.with(3, entry);
        const targets = listeningTargets({...passage, exampleWords}, parts);
        assert.equal(targets.has(parts.indexOf("rainy")), false);
        assert.equal(targets.get(parts.indexOf("day")).phrase, undefined);
        assert.ok(targets.get(parts.indexOf("day")).word);
    }
});
