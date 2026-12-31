import assert from "node:assert/strict";
import {test} from "node:test";
import {addImprovements, completeTake, nextStep} from "../src/features/practice/Lessons/practiceSession.ts";
import {exampleTiming, reviewTake, splitPassage} from "../src/features/practice/focusWord.ts";
import {passages} from "../src/features/practice/passage.ts";

test("local takes count once each and revisiting a passage only changes the most recent passage", () => {
    const first = completeTake(undefined, 4);
    const session = completeTake(completeTake(first, 1), 4);
    assert.equal(first.takes, 1);
    assert.equal(session.takes, 3);
    assert.deepEqual(session.passageIds, [1, 4]);
    assert.deepEqual(session.improved, []);
    assert.deepEqual(nextStep(session), {passage: passages[3], target: undefined});
});

test("recap keeps unique passage words from reliable improvements without retaining recordings or scores", () => {
    const parts = splitPassage("Through the clouds");
    const audio = new Blob(["test"]);
    const word = {word: "through", accuracy: 61, startMs: 20, durationMs: 200};
    const better = {...word, accuracy: 90};
    const first = reviewTake(parts, [word], audio).latest;
    const session = completeTake(completeTake(undefined, 2), 2);
    for (const scores of [[{...better, durationMs: null}], [better, better], [{...better, accuracy: 79}]]) {
        const {improved} = reviewTake(parts, scores, audio, first);
        assert.deepEqual(addImprovements(session, parts, improved).improved, []);
    }
    const {improved} = reviewTake(parts, [better], audio, first);
    const result = addImprovements(session, parts, improved);
    assert.deepEqual(addImprovements(result, splitPassage("through"), improved), {
        takes: 2, passageIds: [2], improved: ["Through"], focus: undefined,
    });
    assert.deepEqual(session.improved, []);
});

test("the two th sounds have distinct playable targets and already improved words are skipped", () => {
    const session = completeTake(undefined, 2, {word: "through", sound: "θ"});
    const {passage, target} = nextStep(session);
    assert.equal(passage.title, "Making an appointment");
    assert.deepEqual(target, {word: "Thursday", sound: "θ"});
    const parts = splitPassage(passage.text);
    assert.ok(exampleTiming(parts, parts.indexOf(target.word), passage.exampleWords).durationMs > 0);
    assert.equal(nextStep({...session, improved: ["THURSDAY", "three"]}).target.word, "thirty");
    assert.equal(nextStep(completeTake(session, 5, {word: "that", sound: "ð"})).target.word, "this");
});

test("no suitable timed example means a return to the last passage", () => {
    const session = completeTake(undefined, 5, {word: "three", sound: "θ"});
    const fallback = {passage: passages[4], target: undefined};
    assert.deepEqual(nextStep({...session, improved: ["Thursday", "through", "thirty"]}), fallback);
    assert.deepEqual(nextStep(completeTake(session, 5, {word: "three", sound: "i"})), fallback);
});
