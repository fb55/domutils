import { ElementType } from "domelementtype";
import { type AnyNode, Element } from "domhandler";
import { beforeAll, describe, expect, it } from "vitest";

import fixture from "./__fixtures__/fixture.js";
import {
    getElementById,
    getElements,
    getElementsByClassName,
    getElementsByTagName,
    getElementsByTagType,
} from "./legacy.js";

describe("legacy", () => {
    // Set up expected structures
    const expected = {
        idAsdf: fixture[1] as Element,
        tag2: [] as AnyNode[],
        typeScript: [] as AnyNode[],
    };

    beforeAll(() => {
        for (let index = 0; index < 20; ++index) {
            const node = fixture[index * 2 + 1] as Element;
            expected.tag2.push(node.children[5]);
            expected.typeScript.push(node.children[1]);
        }
    });

    describe("getElements", () => {
        it("returns the node with the specified ID", () =>
            expect(getElements({ id: "asdf" }, fixture, true, 1)).toEqual([
                expected.idAsdf,
            ]));

        it("returns empty array for unknown IDs", () =>
            expect(getElements({ id: "asdfs" }, fixture, true)).toHaveLength(
                0,
            ));

        it("returns the node for a ID function", () =>
            expect(
                getElements({ id: (id) => id === "asdf" }, fixture, true, 1),
            ).toEqual([expected.idAsdf]));

        it("returns the nodes with the specified tag name", () =>
            expect(getElements({ tag_name: "tag2" }, fixture, true)).toEqual(
                expected.tag2,
            ));

        it("returns empty array for unknown tag names", () =>
            expect(
                getElements({ tag_name: "asdfs" }, fixture, true),
            ).toHaveLength(0));

        it("returns all elements for wildcard tag names", () =>
            expect(getElements({ tag_name: "*" }, fixture, true)).toHaveLength(
                60,
            ));

        it("returns the nodes with the specified tag name function", () =>
            expect(
                getElements(
                    { tag_name: (name) => name === "tag2" },
                    fixture,
                    true,
                ),
            ).toEqual(expected.tag2));

        it("returns the nodes with the specified tag type", () =>
            expect(getElements({ tag_type: "script" }, fixture, true)).toEqual(
                expected.typeScript,
            ));

        it("returns empty array for unknown tag types", () =>
            expect(
                getElements({ tag_type: "video" }, fixture, true),
            ).toHaveLength(0));

        it("returns the nodes with the specified tag type function", () =>
            expect(
                getElements(
                    { tag_type: (type) => type === "script" },
                    fixture,
                    true,
                ),
            ).toEqual(expected.typeScript));

        it("returns elements for contains", () =>
            expect(
                getElements({ tag_contains: "text" }, fixture, true),
            ).toHaveLength(20));

        it("returns elements for contains function", () =>
            expect(
                getElements(
                    { tag_contains: (text) => text === "text" },
                    fixture,
                    true,
                ),
            ).toHaveLength(20));
    });

    describe("getElementById", () => {
        it("returns the specified node", () =>
            expect(getElementById("asdf", fixture, true)).toBe(
                expected.idAsdf,
            ));

        it("returns `null` for unknown IDs", () =>
            expect(getElementById("asdfs", fixture, true)).toBeNull());
    });

    describe("getElementsByClassName", () => {
        it("returns the specified nodes", () =>
            expect(
                getElementsByClassName("class1", fixture, true),
            ).toHaveLength(20));

        it("returns empty array for unknown class names", () =>
            expect(
                getElementsByClassName("class23", fixture, true),
            ).toHaveLength(0));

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

    describe("getElementsByTagName", () => {
        it("returns the specified nodes", () =>
            expect(getElementsByTagName("tag2", fixture, true)).toEqual(
                expected.tag2,
            ));

        it("returns empty array for unknown tag names", () =>
            expect(getElementsByTagName("tag23", fixture, true)).toHaveLength(
                0,
            ));
    });

    describe("getElementsByTagType", () => {
        it("returns the specified nodes", () =>
            expect(
                getElementsByTagType(ElementType.Script, fixture, true),
            ).toEqual(expected.typeScript));

        it("returns empty array for unknown tag types", () =>
            expect(
                getElementsByTagType("video" as never, fixture, true),
            ).toHaveLength(0));
    });
});
