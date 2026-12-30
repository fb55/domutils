import { ElementType } from "domelementtype";
import { type AnyNode, Element } from "domhandler";
import { parseDocument } from "htmlparser2";
import { describe, expect, it } from "vitest";

import {
    getElementById,
    getElements,
    getElementsByClassName,
    getElementsByTagName,
    getElementsByTagType,
} from "./legacy.js";

describe("legacy", () => {
    describe("getElements", () => {
        const { children } = parseDocument(
            '<div id="a"><script>text</script><p>other</p></div>',
        );
        const [div] = children as Element[];
        const [script, p] = div.children as Element[];

        it.each<[string, Parameters<typeof getElements>[0], AnyNode[]]>([
            ["an ID", { id: "a" }, [div]],
            ["any tag name", { tag_name: "*" }, [div, script, p]],
            ["a tag name function", { tag_name: (name) => name === "p" }, [p]],
            ["a tag type", { tag_type: "script" }, [script]],
            [
                "a tag type function",
                { tag_type: (type) => type === "script" },
                [script],
            ],
            ["text", { tag_contains: "text" }, script.children],
            [
                "a text function",
                { tag_contains: (text) => text !== "other" },
                script.children,
            ],
        ])("returns the nodes with %s", (_name, options, expected) => {
            expect(getElements(options, children, true)).toEqual(expected);
            expect(getElements(options, children, true, 1)).toEqual([
                expected[0],
            ]);
        });
    });

    it("getElementById returns the first match or `null`", () => {
        const nodes = parseDocument(
            'text<p><b id="b"></b></p><b id="b"></b><i id="a"></i>',
        ).children;
        const [, p, , i] = nodes as Element[];

        expect(getElementById((id) => id === "a", nodes)).toBe(i);
        expect(getElementById("b", nodes)).toBe(p.children[0]);
        expect(getElementById("c", nodes)).toBeNull();
    });

    describe("getElementsByClassName", () => {
        it("matches class names as whitespace-separated tokens", () => {
            const both = new Element("div", { class: "foo bar" });
            const superset = new Element("div", {
                class: "foobar\tbar foo",
            });
            const barOnly = new Element("span", { class: "bar" });
            const substring = new Element("p", { class: "foobar" });
            const empty = new Element("p", { class: "" });
            const nodes = [both, superset, barOnly, substring, empty];

            expect(getElementsByClassName("foo", nodes)).toEqual([
                both,
                superset,
            ]);
            expect(getElementsByClassName(" foo\nbar ", nodes)).toEqual([
                both,
                superset,
            ]);
            expect(getElementsByClassName("", nodes)).toEqual([]);
        });

        it("splits class names only on ASCII whitespace", () => {
            const nbsp = new Element("div", { class: "foo\u00A0bar" });
            const nodes = [nbsp];

            // NBSP is part of the class name, not a separator.
            expect(getElementsByClassName("foo", nodes)).toEqual([]);
            expect(getElementsByClassName("foo\u00A0bar", nodes)).toEqual([
                nbsp,
            ]);
            expect(getElementsByClassName("\u00A0", nodes)).toEqual([]);
        });
    });

    it("getElementsByTagName and getElementsByTagType return the matching nodes", () => {
        const document = parseDocument(
            "<div><p></p><script></script><script></script></div>",
        );
        const [p, ...scripts] = (document.children[0] as Element).children;

        expect(getElementsByTagName("p", document)).toEqual([p]);
        expect(getElementsByTagType(ElementType.Script, document)).toEqual(
            scripts,
        );
    });
});
