import type { Element } from "domhandler";
import { parseDocument } from "htmlparser2";
import { describe, expect, it } from "vitest";

import {
    getAttributeValue,
    getName,
    getSiblings,
    hasAttrib,
    nextElementSibling,
    prevElementSibling as previousElementSibling,
} from "./traversal.js";

function parseDOM(markup: string) {
    return parseDocument(markup).children;
}

describe("traversal", () => {
    describe("getSiblings", () => {
        it("returns an element's siblings", () => {
            const dom = parseDOM("<div><h1></h1><p><p><p></div>")[0] as Element;

            expect(getSiblings(dom.children[1])).toHaveLength(4);
        });

        it("returns a root element's siblings in order", () => {
            const nodes = parseDOM("<p></p>".repeat(3));
            for (const node of nodes) node.parent = null;

            expect(getSiblings(nodes[1])).toStrictEqual(nodes);
        });
    });

    describe("hasAttrib", () => {
        it("only reports own attributes that have a value", () => {
            const div = parseDOM("<div class=test>")[0] as Element;

            expect(hasAttrib(div, "class")).toBe(true);
            expect(hasAttrib(div, "constructor")).toBe(false);

            div.attribs["class"] = null as never;

            expect(hasAttrib(div, "class")).toBe(false);
            expect(hasAttrib(parseDOM("text")[0] as never, "class")).toBe(
                false,
            );
        });
    });

    it("nextElementSibling and prevElementSibling skip text", () => {
        const nodes = parseDOM("a<h1></h1>b<p></p>c");
        const [, heading, , paragraph] = nodes;

        expect(nextElementSibling(heading)).toBe(paragraph);
        expect(nextElementSibling(paragraph)).toBeNull();
        expect(previousElementSibling(paragraph)).toBe(heading);
        expect(previousElementSibling(heading)).toBeNull();
    });

    describe("getAttributeValue", () => {
        it("should return undefined if a random node is passed", () =>
            expect(
                getAttributeValue(parseDOM("TEXT")[0] as never, "id"),
            ).toBeUndefined());
    });

    describe("getName", () => {
        it("returns the name of the element", () =>
            expect(getName(parseDOM("<div>")[0] as Element)).toBe("div"));
    });
});
