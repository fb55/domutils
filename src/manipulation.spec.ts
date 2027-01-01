import {
    type ChildNode,
    Document,
    Element,
    type ParentNode,
    Text,
} from "domhandler";
import { parseDocument } from "htmlparser2";
import { describe, expect, it } from "vitest";

import {
    append,
    appendChild,
    prepend,
    prependChild,
    removeElement,
    replaceElement,
} from "./manipulation.js";
import { getOuterHTML } from "./stringify.js";

function parseDOM(markup: string) {
    return parseDocument(markup).children;
}

function chain(nodes: Element[]): void {
    let parent: ParentNode = new Document([]);
    for (const node of nodes) {
        appendChild(parent, node);
        parent = node;
    }
}

describe("manipulation", () => {
    describe("insertion", () => {
        it.each([
            ["append", append, ["img", "span"], ["object", "span"]],
            ["prepend", prepend, ["span", "img"], ["span", "object"]],
            [
                "appendChild",
                (node: ChildNode, child: ChildNode) =>
                    appendChild(node.parent as Element, child),
                ["img", "span"],
                ["object", "span"],
            ],
            [
                "prependChild",
                (node: ChildNode, child: ChildNode) =>
                    prependChild(node.parent as Element, child),
                ["span", "img"],
                ["span", "object"],
            ],
        ])(
            "%s should take the node out of its old parent",
            (_name, insert, first, second) => {
                const parents = parseDOM(
                    "<p><img/></p><p><object/></p>",
                ) as Element[];
                const [image, object] = parents.map(
                    ({ children }) => children[0],
                );
                const [span] = parseDOM("<span></span>");
                function names() {
                    return parents.map(({ children }) =>
                        (children as Element[]).map(({ name }) => name),
                    );
                }

                insert(image, span);

                expect(names()).toEqual([first, ["object"]]);

                insert(object, span);

                expect(names()).toEqual([["img"], second]);
            },
        );
    });

    describe("removeElement", () => {
        it("should correctly remove element", () => {
            const [parent] = parseDOM("<p><img/><object/></p>") as Element[];
            const [image, object] = parent.children;

            removeElement(image);

            expect(image.next).toBeNull();
            expect(image.prev).toBeNull();
            expect(image.parent).toBeNull();
            expect(parent.children).toEqual([object]);
        });
    });

    describe("replaceElement", () => {
        it("moves an adjacent sibling without duplicating it", () => {
            const parent = parseDOM(
                "<div><a></a><b></b><c></c></div>",
            )[0] as Element;
            const [replacement, old, next] = parent.children;
            replaceElement(old, replacement);

            expect(parent.children).toHaveLength(2);
            expect(parent.children[0]).toBe(replacement);
            expect(parent.children[1]).toBe(next);
            expect(replacement.parent).toBe(parent);
            expect(old.parent).toBeNull();
            expect(replacement.next).toBe(next);
            expect(next.prev).toBe(replacement);
            expect(replacement.prev).toBeNull();
            expect(next.next).toBeNull();
        });

        it("detaches the replaced node's sibling links", () => {
            const parent = parseDOM(
                "<div><a></a><b></b><c></c></div>",
            )[0] as Element;
            const old = parent.children[1];
            const replacement = parseDOM("<span></span>")[0];
            replaceElement(old, replacement);
            removeElement(old);

            expect(parent.children[0].next).toBe(replacement);
            expect(parent.children[2].prev).toBe(replacement);
        });

        it("should allow replaced elements to be appended later (#966)", () => {
            const div = parseDOM("<div><p>")[0] as Element;
            const template = parseDOM("<template></template>")[0] as Element;
            const p = div.children[0];

            // We want to wrap the inner <p> in a <template>
            replaceElement(p, template);
            appendChild(template, p);

            expect(div).toMatchInlineSnapshot(`
                <div>
                  <template>
                    <p />
                  </template>
                </div>
            `);
        });
    });

    describe("cyclic insertion", () => {
        it.each([
            {
                name: "appendChild",
                move: (div: Element) => appendChild(div, div),
            },
            {
                name: "prependChild",
                move: (div: Element) => prependChild(div, div),
            },
            {
                name: "append",
                move: (div: Element, p: Element) => append(p, div),
            },
            {
                name: "prepend",
                move: (div: Element, p: Element) => prepend(p, div),
            },
            {
                name: "replaceElement",
                move: (div: Element, p: Element) => replaceElement(p, div),
            },
            {
                name: "replaceElement (with the node itself)",
                move: (_div: Element, p: Element) => replaceElement(p, p),
            },
        ])("$name should skip moving a node into itself", ({ move }) => {
            const html =
                "<h1></h1><div><section><b></b><p>x</p><em></em></section></div><h2></h2>";
            // oxlint-disable-next-line no-underscore-dangle -- `document` names the browser global.
            const document_ = parseDocument(html);
            const [h1, div, h2] = document_.children as Element[];
            const section = div.children[0] as Element;
            const [b, p, em] = section.children as Element[];

            move(div, p);

            expect(div.parent).toBe(document_);
            expect(section.parent).toBe(div);
            expect(p.parent).toBe(section);

            for (const [previous, node, next] of [
                [h1, div, h2],
                [b, p, em],
            ]) {
                expect(node.prev).toBe(previous);
                expect(node.next).toBe(next);
                expect(previous.next).toBe(node);
                expect(next.prev).toBe(node);
            }

            // oxlint-disable-next-line typescript/no-deprecated -- Compare the serialized document with its source.
            expect(getOuterHTML(document_)).toBe(html);
        });

        it("should skip moving a node with constructor children into itself", () => {
            const node = new Element("a", {}, [
                new Element("x", {}),
                new Element("y", {}),
            ]);
            const b = new Element("b", {});
            appendChild(node, b);
            const c = new Element("c", {});
            appendChild(b, c);

            appendChild(c, node);

            expect(c.children).toHaveLength(0);
            expect(node.parent).toBeNull();
        });

        it("should skip moving a node below its first child's children", () => {
            const [node, first, last, inner, target] = [
                "a",
                "b",
                "c",
                "d",
                "e",
            ].map((name) => new Element(name, {}));
            appendChild(node, first);
            appendChild(node, last);
            appendChild(first, inner);
            appendChild(inner, target);

            appendChild(target, node);

            expect(target.children).toHaveLength(0);
            expect(node.parent).toBeNull();
        });

        it.each([
            { name: "appending to the deepest node", build: chain },
            {
                name: "appending each node to the next",
                build(nodes: Element[]) {
                    for (let index = 1; index < nodes.length; index++) {
                        appendChild(nodes[index], nodes[index - 1]);
                    }
                },
            },
            {
                name: "wrapping every node",
                build(nodes: Element[]) {
                    chain(nodes);
                    for (const node of nodes) {
                        const wrapper = new Element("span", {});
                        prepend(node, wrapper);
                        appendChild(wrapper, node);
                    }
                },
            },
        ])("should stay linear when $name of a deep chain", ({ build }) => {
            const length = 1000;
            let reads = 0;
            const nodes = Array.from({ length }, () => {
                const node = new Element("div", {});
                appendChild(node, new Text("x"));
                let parent: ParentNode | null = null;
                let { children } = node;
                Object.defineProperties(node, {
                    parent: {
                        get() {
                            reads++;
                            return parent;
                        },
                        set(value: ParentNode | null) {
                            parent = value;
                        },
                    },
                    children: {
                        get() {
                            reads++;
                            return children;
                        },
                        set(value: ChildNode[]) {
                            children = value;
                        },
                    },
                });
                return node;
            });

            build(nodes);

            expect(reads).toBeLessThan(20 * length);
        });
    });
});
