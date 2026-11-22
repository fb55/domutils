import { type Document, Element } from "domhandler";
import { parseDocument } from "htmlparser2";
import { beforeEach, describe, expect, it } from "vitest";

import {
    compareDocumentPosition,
    removeSubsets,
    uniqueSort,
} from "./helpers.js";
import { filter } from "./querying.js";

/**
 * Counts array reads to detect repeated membership scans.
 *
 * @param nodes Nodes to instrument.
 * @returns The instrumented array and its read count.
 */
function countReads(nodes: Element[]): [Element[], () => number] {
    let reads = 0;
    const proxy = new Proxy(nodes, {
        get(target, property, receiver): unknown {
            reads++;
            return Reflect.get(target, property, receiver);
        },
    });
    return [proxy, () => reads];
}

describe("helpers", () => {
    describe("removeSubsets", () => {
        it("does not repeatedly walk shared ancestors", () => {
            let parent = new Element("div", {});
            const counter = { reads: 0 };
            for (let depth = 0; depth < 1000; depth++) {
                const ancestor = parent;
                parent = new Element("div", {});
                Object.defineProperty(parent, "parent", {
                    get() {
                        counter.reads++;
                        return ancestor;
                    },
                });
            }
            const leaves = Array.from({ length: 1000 }, () => {
                const leaf = new Element("p", {});
                leaf.parent = parent;
                return leaf;
            });
            expect(removeSubsets([...leaves])).toStrictEqual(leaves);
            expect(counter.reads).toBeLessThan(3000);
        });

        it("does not walk the ancestors of a single node", () => {
            const leaf = new Element("p", {});
            let reads = 0;
            Object.defineProperty(leaf, "parent", {
                get() {
                    reads++;
                    return new Element("div", {});
                },
            });
            expect(removeSubsets([leaf])).toStrictEqual([leaf]);
            expect(reads).toBe(0);
        });

        const dom = parseDocument("<div><p><span></span></p><p></p></div>")
            .children[0] as Element;

        it("leaves an unchanged input untouched", () => {
            const nodes = Object.freeze([dom.children[0], dom.children[1]]);
            expect(removeSubsets(nodes as Element[])).toBe(nodes);
        });

        it("removes identical trees", () =>
            expect(removeSubsets([dom, dom])).toHaveLength(1));

        it("Removes subsets found first", () => {
            const firstChild = dom.children[0] as Element;
            const matches = removeSubsets([dom, firstChild.children[0]]);
            expect(matches).toHaveLength(1);
        });

        it("Removes subsets found last", () =>
            expect(removeSubsets([dom.children[0], dom])).toHaveLength(1));

        it("Does not remove unique trees", () =>
            expect(
                removeSubsets([dom.children[0], dom.children[1]]),
            ).toHaveLength(2));

        it("Handles large arrays in linear time", () => {
            const divs = parseDocument("<div><p></p></div>".repeat(500))
                .children as Element[];
            const ps = divs.map((div) => div.children[0] as Element);
            const [nodes, reads] = countReads([...ps, ...divs, ...divs]);

            expect(removeSubsets(nodes)).toStrictEqual(divs);
            expect(reads()).toBeLessThan(10 * nodes.length);
        });
    });

    describe("compareDocumentPosition", () => {
        const markup = "<div><p><span></span></p><a></a></div>";
        const dom = parseDocument(markup).children[0] as Element;
        const p = dom.children[0] as Element;
        const span = p.children[0];
        const a = dom.children[1];

        it("reports when the first node occurs before the second indirectly", () =>
            expect(compareDocumentPosition(span, a)).toBe(2));

        it("reports when the first node contains the second", () =>
            expect(compareDocumentPosition(p, span)).toBe(10));

        it("reports when the first node occurs after the second indirectly", () =>
            expect(compareDocumentPosition(a, span)).toBe(4));

        it("reports when the first node is contained by the second", () =>
            expect(compareDocumentPosition(span, p)).toBe(20));

        it("reports when the nodes belong to separate documents", () => {
            const otherDom = parseDocument(markup).children[0] as Element;
            const other = (otherDom.children[0] as Element).children[0];

            expect(compareDocumentPosition(span, other)).toBe(1);
        });

        it("reports when the nodes are identical", () =>
            expect(compareDocumentPosition(span, span)).toBe(0));

        it("does not end up in infinite loop (#109)", () => {
            const siblings = parseDocument(
                "<div><span>1</span><span>2</span></div>",
            ).children[0] as Element;

            expect(
                compareDocumentPosition(
                    siblings.children[0],
                    (siblings.children[0] as Element).children[0],
                ),
            ).toBe(10);
        });

        it("reports the correct order when a sibling is a comment", () => {
            const siblings = parseDocument("<div><p></p><!--c--><a></a></div>")
                .children[0] as Element;
            const [paragraph, comment, anchor] = siblings.children;

            expect(compareDocumentPosition(paragraph, comment)).toBe(2);
            expect(compareDocumentPosition(comment, paragraph)).toBe(4);
            expect(compareDocumentPosition(comment, anchor)).toBe(2);
            expect(compareDocumentPosition(anchor, comment)).toBe(4);
        });

        it("reports the order of siblings below a deep chain of ancestors", () => {
            const depth = 2000;
            let parent = parseDocument(`${"<div>".repeat(depth)}<p></p><a></a>`)
                .children[0] as Element;
            while ((parent.children[0] as Element).name === "div") {
                parent = parent.children[0] as Element;
            }
            const [first, second] = parent.children;

            expect(compareDocumentPosition(second, first)).toBe(4);
        });
    });

    describe("uniqueSort", () => {
        let root: Document;
        let dom: Element;
        let p: Element;
        let span: Element;
        let a: Element;

        beforeEach(() => {
            root = parseDocument("<div><p><span></span></p><a></a></div>");
            [dom] = root.children as Element[];
            [p, a] = dom.children as Element[];
            [span] = p.children as Element[];
        });

        it("leaves unique elements untouched", () =>
            expect(uniqueSort([p, a])).toStrictEqual([p, a]));

        it("removes duplicate elements", () =>
            expect(uniqueSort([p, a, p])).toStrictEqual([p, a]));

        it("sorts a comment sibling into document order", () => {
            const withComment = parseDocument(
                "<div><p></p><!--c--><a></a></div>",
            ).children[0] as Element;
            const [firstP, comment, lastA] = withComment.children;

            expect(uniqueSort([lastA, comment, firstP])).toStrictEqual([
                firstP,
                comment,
                lastA,
            ]);
        });

        it("sorts nodes in document order", () =>
            expect(uniqueSort([a, dom, span, p])).toStrictEqual([
                dom,
                p,
                span,
                a,
            ]));
        it("puts the document node in the right spot", () =>
            expect(uniqueSort([a, dom, span, root, p])).toStrictEqual([
                root,
                dom,
                p,
                span,
                a,
            ]));

        it("skips holes in sparse arrays", () => {
            const nodes: Element[] = [];
            nodes[0] = new Element("p", {});
            nodes[2] = new Element("p", {});
            expect(uniqueSort(nodes)).toHaveLength(2);
        });

        it("removes duplicates from large arrays in linear time", () => {
            // Distinct attributes, so that the order check below cannot pass by structural equality.
            const detached = Array.from(
                { length: 1000 },
                (_, index) => new Element("p", { index: String(index) }),
            );
            const reversed = [...detached];
            reversed.reverse();
            const [nodes, reads] = countReads([...detached, ...reversed]);

            // Detached nodes keep their order, and the last occurrence is kept.
            expect(uniqueSort(nodes)).toStrictEqual(reversed);
            expect(reads()).toBeLessThan(10 * nodes.length);
        });

        it("sorts many nodes of every type into document order", () => {
            const document = parseDocument(
                Array.from(
                    { length: 8 },
                    (_, index) =>
                        `<div id=${index}><p>${index}<!--${index}--><a></a></p>${index}</div>`,
                ).join(""),
            );
            const nodes = filter(() => true, document);
            const reversed = [...nodes];
            reversed.reverse();
            expect(uniqueSort(reversed)).toStrictEqual(nodes);
        });

        it("keeps many nodes of separate trees in input order", () => {
            const first = filter(
                () => true,
                parseDocument("<p></p>".repeat(20)),
            );
            const second = filter(
                () => true,
                parseDocument("<b></b>".repeat(20)),
            );
            const nodes = first.flatMap((node, index) => [node, second[index]]);
            expect(uniqueSort(nodes)).toStrictEqual(nodes);
        });

        it("sorts many nodes when their parent no longer lists the last", () => {
            const document = parseDocument("<p></p>".repeat(32));
            const nodes = [...document.children];
            document.children = nodes.slice(0, -1);
            const listed = Array.from({ length: 31 }, (_, index) => index);

            // `compareDocumentPosition` puts the node its parent does not list first.
            expect(
                uniqueSort(nodes).map((node) => nodes.indexOf(node)),
            ).toStrictEqual([31, ...listed]);
        });

        it("sorts many nodes when a node no longer lists its only child", () => {
            const document = parseDocument(
                `${"<p></p>".repeat(30)}<section><b></b></section>`,
            );
            const section = document.children[30] as Element;
            const nodes = [...document.children, ...section.children];
            section.children = [];
            const listed = Array.from({ length: 30 }, (_, index) => index);

            // `compareDocumentPosition` decides this order; here it puts the unlisted child first.
            expect(
                uniqueSort(nodes).map((node) => nodes.indexOf(node)),
            ).toStrictEqual([...listed, 31, 30]);
        });

        it("sorts many nodes when their parent lists one twice at the end and not the last", () => {
            const document = parseDocument("<p></p>".repeat(32));
            const nodes = [...document.children];
            // Cheerio's `replaceWith` of a node with itself and `append` of a node twice leave this list.
            document.children = [
                ...nodes.slice(2, 31),
                nodes[0],
                nodes[1],
                nodes[1],
            ];

            // Every node is kept once, in the order `compareDocumentPosition` gives.
            expect(
                uniqueSort(nodes).map((node) => nodes.indexOf(node)),
            ).toStrictEqual([
                31,
                ...Array.from({ length: 29 }, (_, index) => index + 2),
                0,
                1,
            ]);
        });

        it("sorts many nodes when their parent lists one that names no parent", () => {
            const document = parseDocument("<p></p>".repeat(32));
            const nodes = [...document.children];
            // The document still lists the node, which no longer names a parent.
            nodes[0].parent = null;
            const reversed = [...nodes];
            reversed.reverse();

            // `compareDocumentPosition` keeps the detached node where the input has it.
            expect(uniqueSort(reversed)).toStrictEqual([
                ...nodes.slice(1),
                nodes[0],
            ]);
        });

        it("sorts many nodes when a node lists its ancestor as a child", () => {
            const document = parseDocument(
                `<main>${"<p></p>".repeat(29)}<r><s><i></i></s></r></main>`,
            );
            const main = document.children[0] as Element;
            const r = main.children[29] as Element;
            const s = r.children[0] as Element;
            const expected = [
                ...main.children.slice(0, 29),
                r,
                s,
                ...s.children,
            ];
            // Cheerio's `$(s).append([r, r])` leaves `r` with its parent and `s` listing it.
            const children = [...s.children, r];
            let reads = 0;
            Object.defineProperty(s, "children", {
                get() {
                    // oxlint-disable-next-line vitest/no-conditional-in-test -- Stop a walk that would not end.
                    if (++reads > 100) throw new Error("Too many reads");
                    return children;
                },
            });

            expect(uniqueSort([r, s, children[0], ...expected])).toStrictEqual(
                expected,
            );
            expect(reads).toBeLessThan(10);
        });

        it("sorts siblings in linear time", () => {
            const document = parseDocument("<p></p>".repeat(1000));
            const [children, reads] = countReads(
                document.children as Element[],
            );
            document.children = children;

            expect(uniqueSort(children)).toHaveLength(1000);
            expect(reads()).toBeLessThan(10 * 1000);
        });

        it.each([1000, 2000, 4000])(
            "reads only the first children of a parent with %i to sort them",
            (width) => {
                const document = parseDocument("<p></p>".repeat(width));
                const nodes = document.children.slice(0, 32);
                const [children, reads] = countReads(
                    document.children as Element[],
                );
                document.children = children;

                expect(uniqueSort(nodes)).toStrictEqual(nodes);
                expect(reads()).toBeLessThan(100);
            },
        );

        it("does not repeatedly walk shared ancestors", () => {
            let parent = new Element("div", {});
            let reads = 0;
            for (let depth = 0; depth < 1000; depth++) {
                const ancestor = parent;
                parent = new Element("div", {});
                ancestor.children = [parent];
                Object.defineProperty(parent, "parent", {
                    // oxlint-disable-next-line no-loop-func -- Every getter adds to the same counter.
                    get() {
                        reads++;
                        return ancestor;
                    },
                });
            }
            const leaves = Array.from({ length: 1000 }, () => {
                const leaf = new Element("p", {});
                leaf.parent = parent;
                return leaf;
            });
            parent.children = leaves;

            expect(uniqueSort(leaves)).toStrictEqual(leaves);
            // Only the first leaf climbs the chain, reading each of its 1000 links once.
            expect(reads).toBe(1000);
        });
    });
});
