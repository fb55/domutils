import { ElementType } from "domelementtype";
import {
    type AnyNode,
    type Element,
    isTag,
    isText,
    type Text,
} from "domhandler";
import { parseDocument } from "htmlparser2";
import { describe, expect, expectTypeOf, it, vi } from "vitest";

import { existsOne, filter, find, findAll, findOne } from "./querying.js";

/**
 * Searches `<a><b><c><p>` below `depth` divs, with iterators for the
 * child lists of a, b and c that log their name when closed.
 *
 * @param depth - Number of divs around `a`.
 * @param isMatch - Function to test nodes on.
 * @param patch - Changes the iterator of the named element's children.
 * @returns The result or error, and the names of the closed lists.
 */
function findOneLogged(
    depth: number,
    isMatch: (element: Element) => boolean,
    patch: (iterator: Iterator<AnyNode>, name: string) => void,
) {
    const nodes = parseDocument(`${"<div>".repeat(depth)}<a><b><c><p></p>`);
    const log: string[] = [];
    let element = nodes.children[0] as Element;
    while (element.name !== "p") {
        const { name, children } = element;
        if (name !== "div") {
            Object.defineProperty(children, Symbol.iterator, {
                value() {
                    const values = children.values();
                    const iterator: Iterator<AnyNode> = {
                        next: () => values.next(),
                        return() {
                            log.push(name);
                            return { done: true, value: undefined };
                        },
                    };
                    patch(iterator, name);
                    return iterator;
                },
            });
        }
        element = children[0] as Element;
    }
    try {
        return { result: findOne(isMatch, nodes), log };
    } catch (error) {
        return { result: error, log };
    }
}

describe("querying", () => {
    const manyNodesWide = parseDocument(
        `<body>${"<div></div>".repeat(200_000)}Text</body>`,
    );
    const someDeepNodes = parseDocument(
        "<body><div><div></div></div><div><p></p></div></body>",
    );

    describe("type guards", () => {
        const document = parseDocument("before<div>inside</div>after");

        it("should accept single text and comment nodes", () => {
            const [text, comment] = parseDocument("text<!--marker-->").children;
            const found = find(isText, text, true, 1);

            expectTypeOf(found).toEqualTypeOf<Text[]>();

            expect(found).toEqual([text]);

            const isMatch = vi.fn(() => true);

            expect(findOne(isMatch, comment)).toBeNull();
            expect(isMatch).not.toHaveBeenCalled();
        });

        it("should narrow filtered nodes using a type guard", () => {
            const elements = filter(isTag, document);
            const text = filter(isText, document);

            expectTypeOf(elements).toEqualTypeOf<Element[]>();
            expectTypeOf(text).toEqualTypeOf<Text[]>();

            expect(elements.map((element) => element.name)).toEqual(["div"]);
            expect(text.map((node) => node.data)).toEqual([
                "before",
                "inside",
                "after",
            ]);
        });

        it("should distinguish type guards and boolean predicates", () => {
            const text = find(isText, document, true, 1);
            const directText = find(
                isText,
                document.children,
                false,
                Number.POSITIVE_INFINITY,
            );

            expectTypeOf(text).toEqualTypeOf<Text[]>();
            expectTypeOf(directText).toEqualTypeOf<Text[]>();

            expect(text.map((node) => node.data)).toEqual(["before"]);
            expect(directText.map((node) => node.data)).toEqual([
                "before",
                "after",
            ]);

            function isElement(node: AnyNode): boolean {
                return isTag(node);
            }
            const filtered = filter(isElement, document);
            const found = find(isElement, document, true, 1);

            expectTypeOf(filtered).toEqualTypeOf<AnyNode[]>();
            expectTypeOf(found).toEqualTypeOf<AnyNode[]>();

            expect(filtered).toEqual(found);
        });

        it("should narrow element-only query results", () => {
            type Div = Element & { name: "div" };
            function isDiv(element: Element): element is Div {
                return element.name === "div";
            }
            const first = findOne(isDiv, document);
            const all = findAll(isDiv, document);

            expectTypeOf(first).toEqualTypeOf<Div | null>();
            expectTypeOf(all).toEqualTypeOf<Div[]>();

            expect(first?.name).toBe("div");
            expect(all).toEqual([first]);
            expect(findOne(isDiv, document, false)).toBeNull();
            expect(findAll(isDiv, [])).toEqual([]);
        });
    });

    describe("find", () => {
        it("should return no nodes for a zero limit", () => {
            const test = vi.fn(() => true);

            expect(find(test, someDeepNodes, true, 0)).toEqual([]);
            expect(test).not.toHaveBeenCalled();
        });

        it("should accept many children without RangeError", () =>
            expect(
                find(
                    (element) => element.type === ElementType.Tag,
                    manyNodesWide,
                    true,
                    Number.POSITIVE_INFINITY,
                ),
            ).toHaveLength(200_001));

        it("should read lists by index when not recursing", () => {
            const nodes = [...someDeepNodes.children];
            Object.defineProperty(nodes, Symbol.iterator, {
                // oxlint-disable-next-line no-empty-function -- An iterator that yields nothing.
                *value() {},
            });

            expect(find(() => true, nodes, false, 1)).toStrictEqual(
                someDeepNodes.children,
            );
        });

        it("should keep every direct match up to the limit", () => {
            const nodes = parseDocument("<a></a><b></b><c></c>").children;

            expect(find(() => true, nodes, false, 2)).toStrictEqual(
                nodes.slice(0, 2),
            );
        });

        it("should respect limit", () =>
            expect(
                find(
                    (element) => element.type === ElementType.Tag,
                    manyNodesWide,
                    true,
                    20,
                ),
            ).toHaveLength(20));

        it("should find text nodes", () =>
            expect(
                find(
                    (element) => element.type === ElementType.Text,
                    manyNodesWide,
                    true,
                    Number.POSITIVE_INFINITY,
                ),
            ).toHaveLength(1));
    });

    describe("findAll", () => {
        it("should accept many children without RangeError", () => {
            expect(
                findAll((element) => element.name === "div", manyNodesWide),
            ).toHaveLength(200_000);
        });
    });

    describe("filter", () => {
        it("should accept many children without RangeError", () =>
            expect(
                filter(
                    (element) => element.type === ElementType.Tag,
                    manyNodesWide,
                ),
            ).toHaveLength(200_001));

        it("should turn a single node into an array", () =>
            expect(
                filter(
                    (element) => element.type === ElementType.Tag,
                    manyNodesWide.children[0],
                ),
            ).toHaveLength(200_001));
    });

    describe("findOne", () => {
        it("searches deeply nested nodes without overflowing", () => {
            const nodes = parseDocument(`${"<div>".repeat(20_000)}<p></p>`);

            expect(findOne(() => false, nodes)).toBeNull();

            let visited = 0;
            const found = findOne((node) => {
                visited++;
                return node.name === "p";
            }, nodes);

            expect(found).toHaveProperty("name", "p");
            expect(visited).toBe(20_001);
        });

        it("should iterate child lists below the depth switch", () => {
            const nodes = parseDocument(`${"<div>".repeat(300)}<p></p>`);
            const [selected] = parseDocument("<i></i>").children;
            let parent = nodes.children[0] as Element;
            while ((parent.children[0] as Element).name === "div") {
                parent = parent.children[0] as Element;
            }
            let isClosed = false;
            Object.defineProperty(parent.children, Symbol.iterator, {
                *value() {
                    try {
                        yield selected;
                    } finally {
                        isClosed = true;
                    }
                },
            });

            expect(findOne((element) => element.name === "i", nodes)).toBe(
                selected,
            );
            expect(isClosed).toBe(true);
        });

        it("closes every open list when the callback throws", () => {
            const error = new Error("callback");
            for (const depth of [1, 300]) {
                function isMatch(element: Element) {
                    // oxlint-disable-next-line vitest/no-conditional-in-test -- The callback throws on one element only.
                    if (element.name === "p") throw error;
                    return false;
                }

                // oxlint-disable-next-line no-empty-function -- Leave the iterators unchanged.
                expect(findOneLogged(depth, isMatch, () => {})).toEqual({
                    result: error,
                    log: ["c", "b", "a"],
                });
            }
        });

        it("does not close a list whose iterator result throws", () => {
            const error = new Error("iterator");
            const patches = [
                (iterator: Iterator<AnyNode>) => {
                    iterator.next = () => {
                        throw error;
                    };
                },
                (iterator: Iterator<AnyNode>) => {
                    iterator.next = () => ({
                        done: false,
                        get value(): AnyNode {
                            throw error;
                        },
                    });
                },
            ];
            for (const depth of [1, 300]) {
                for (const patch of patches) {
                    expect(
                        findOneLogged(
                            depth,
                            () => false,
                            (iterator, name) => {
                                // oxlint-disable-next-line vitest/no-conditional-in-test -- Patch one list only.
                                if (name === "c") patch(iterator);
                            },
                        ),
                    ).toEqual({ result: error, log: ["b", "a"] });
                }
            }
        });

        it("throws the first error from closing lists", () => {
            for (const depth of [1, 300]) {
                const { result, log } = findOneLogged(
                    depth,
                    (element) => element.name === "p",
                    (iterator, name) => {
                        // oxlint-disable-next-line typescript/unbound-method -- Called with its iterator through the wrapper below.
                        const close = iterator.return;
                        iterator.return = () => {
                            close?.();
                            throw new Error(name);
                        };
                    },
                );

                expect((result as Error).message).toBe("c");
                expect(log).toEqual(["c", "b", "a"]);
            }
        });

        it("reads each iterator's `next` once", () => {
            for (const depth of [1, 300]) {
                let reads = 0;

                expect(
                    findOneLogged(
                        depth,
                        () => false,
                        (iterator) => {
                            // oxlint-disable-next-line typescript/unbound-method -- The test only replaces properties of `next`.
                            const { next } = iterator;
                            // `for...of` calls `next` itself, not its `call` property.
                            Object.defineProperty(next, "call", {
                                value: undefined,
                            });
                            Object.defineProperty(iterator, "next", {
                                get: () => {
                                    reads++;
                                    return next;
                                },
                            });
                        },
                    ),
                ).toEqual({ result: null, log: [] });
                expect(reads).toBe(3);
            }
        });

        it("should find elements", () =>
            expect(
                findOne(
                    (element) => element.name === "body",
                    manyNodesWide.children,
                    true,
                ),
            ).toBe(manyNodesWide.children[0]));

        it("should find elements in children", () =>
            expect(
                findOne(
                    (element) => element.name === "div",
                    manyNodesWide.children,
                    true,
                ),
            ).toBe((manyNodesWide.children[0] as Element).children[0]));

        it("should find elements in children in any branch", () =>
            expect(
                findOne(
                    (element) => element.name === "p",
                    someDeepNodes.children,
                    true,
                ),
            ).toHaveProperty("name", "p"));

        it("should not find elements in children if recurse is false", () =>
            expect(
                findOne(
                    (element) => element.name === "div",
                    manyNodesWide,
                    false,
                ),
            ).toBeNull());

        it("should return `null` if nothing is found", () =>
            expect(findOne(() => false, manyNodesWide)).toBeNull());
    });

    describe("existsOne", () => {
        it("searches deeply nested nodes without overflowing", () => {
            const nodes = parseDocument(`${"<div>".repeat(20_000)}<p></p>`);

            expect(existsOne(() => false, nodes)).toBe(false);

            let visited = 0;
            const isFound = existsOne((node) => {
                visited++;
                return node.name === "p";
            }, nodes);

            expect(isFound).toBe(true);
            expect(visited).toBe(20_001);
        });

        it("reads each child list once, above and below the depth switch", () => {
            for (const depth of [1, 300]) {
                const nodes = parseDocument(`${"<div>".repeat(depth)}<p></p>`);
                let parent = nodes.children[0] as Element;
                while ((parent.children[0] as Element).name === "div") {
                    parent = parent.children[0] as Element;
                }
                const { children } = parent;
                let reads = 0;
                Object.defineProperty(parent, "children", {
                    get: () => {
                        reads++;
                        return children;
                    },
                });

                expect(
                    existsOne((element) => element.name === "p", nodes),
                ).toBe(true);
                expect(reads).toBe(1);
            }
        });

        it("visits a sibling that the callback appends", () => {
            const nodes = parseDocument("<a></a>");
            const [appended] = parseDocument("<b></b>").children;
            const isFound = existsOne((element) => {
                // oxlint-disable-next-line vitest/no-conditional-in-test -- Append once, while visiting the first element.
                if (element.name === "a") nodes.children.push(appended);
                return element.name === "b";
            }, nodes);

            expect(isFound).toBe(true);
        });

        it("throws on a hole before a match", () => {
            const [match] = parseDocument("<b></b>").children;
            const nodes: AnyNode[] = [];
            nodes[1] = match;

            expect(() => existsOne(() => true, nodes)).toThrow(TypeError);
        });

        it("should find elements", () =>
            expect(
                existsOne((element) => element.name === "body", manyNodesWide),
            ).toBe(true));

        it("should find elements in children", () =>
            expect(
                existsOne(
                    (element) => element.name === "div",
                    manyNodesWide.children,
                ),
            ).toBe(true));

        it("should return `false` if nothing is found", () =>
            expect(existsOne(() => false, manyNodesWide)).toBe(false));
    });
});
