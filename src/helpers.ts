import { type AnyNode, hasChildren, type ParentNode } from "domhandler";

/**
 * Given an array of nodes, remove any member that is contained by another
 * member.
 *
 * @category Helpers
 * @param nodes - Nodes to filter.
 * @returns Remaining nodes that aren't contained by other nodes.
 */
export function removeSubsets(nodes: AnyNode[]): AnyNode[] {
    // A single node cannot be inside another member.
    if (nodes.length < 2) return nodes;
    // Iterating the set also drops repeats, keeping the first occurrence.
    const members = new Set(nodes);
    // Ancestors already walked, and whether they are inside a member.
    const known = new Map<ParentNode, boolean>();
    let kept = 0;

    for (const node of members) {
        let ancestor = node.parent;
        while (ancestor && !members.has(ancestor) && !known.has(ancestor)) {
            ancestor = ancestor.parent;
        }
        const isContained =
            ancestor !== null &&
            (members.has(ancestor) || known.get(ancestor) === true);
        for (
            let walked = node.parent;
            walked && walked !== ancestor;
            walked = walked.parent
        ) {
            known.set(walked, isContained);
        }
        if (!isContained) {
            // Only write when the slot changes, so an unchanged input is never written to.
            if (nodes[kept] !== node) nodes[kept] = node;
            kept++;
        }
    }

    if (kept !== nodes.length) nodes.length = kept;
    return nodes;
}
/**
 * @category Helpers
 * @see {@link https://dom.spec.whatwg.org/#dom-node-comparedocumentposition}
 */
export const enum DocumentPosition {
    DISCONNECTED = 1,
    PRECEDING = 2,
    FOLLOWING = 4,
    CONTAINS = 8,
    CONTAINED_BY = 16,
}

/**
 * Compare the position of one node against another node in any other document,
 * returning a bitmask with the values from {@link DocumentPosition}.
 *
 * Document order:
 * > There is an ordering, document order, defined on all the nodes in the
 * > document corresponding to the order in which the first character of the
 * > XML representation of each node occurs in the XML representation of the
 * > document after expansion of general entities. Thus, the document element
 * > node will be the first node. Element nodes occur before their children.
 * > Thus, document order orders element nodes in order of the occurrence of
 * > their start-tag in the XML (after expansion of entities). The attribute
 * > nodes of an element occur after the element and before its children. The
 * > relative order of attribute nodes is implementation-dependent.
 *
 * Source:
 * https://www.w3.org/TR/DOM-Level-3-Core/glossary.html#dt-document-order
 *
 * @category Helpers
 * @param nodeA - The first node to use in the comparison
 * @param nodeB - The second node to use in the comparison
 * @returns A bitmask describing the input nodes' relative position.
 *
 * See https://dom.spec.whatwg.org/#dom-node-comparedocumentposition for
 * a description of these values.
 */
export function compareDocumentPosition(
    nodeA: AnyNode,
    nodeB: AnyNode,
): number {
    if (nodeA === nodeB) {
        return 0;
    }

    const aParents: ParentNode[] = [];
    const bParents: ParentNode[] = [];

    let current = hasChildren(nodeA) ? nodeA : nodeA.parent;
    while (current) {
        aParents.push(current);
        current = current.parent;
    }
    current = hasChildren(nodeB) ? nodeB : nodeB.parent;
    while (current) {
        bParents.push(current);
        current = current.parent;
    }

    // The chains run leaf to root; compare them from the root end.
    let a = aParents.length - 1;
    let b = bParents.length - 1;
    while (a >= 0 && b >= 0 && aParents[a] === bParents[b]) {
        a--;
        b--;
    }

    if (a === aParents.length - 1) {
        return DocumentPosition.DISCONNECTED;
    }

    const sharedParent = aParents[a + 1];
    const siblings: AnyNode[] = sharedParent.children;
    const aSibling = a >= 0 ? aParents[a] : nodeA;
    const bSibling = b >= 0 ? bParents[b] : nodeB;

    if (siblings.indexOf(aSibling) > siblings.indexOf(bSibling)) {
        if (sharedParent === nodeB) {
            return DocumentPosition.FOLLOWING | DocumentPosition.CONTAINED_BY;
        }
        return DocumentPosition.FOLLOWING;
    }
    if (sharedParent === nodeA) {
        return DocumentPosition.PRECEDING | DocumentPosition.CONTAINS;
    }
    return DocumentPosition.PRECEDING;
}

/* oxlint-disable no-labels, max-depth, typescript/no-unsafe-type-assertion -- The linear sort keeps its walk over the ancestors and its labeled exits in one function, and reads back the nodes and positions it stored in `lastIndex`. */
/**
 * Sort an array of nodes based on their relative position in the document,
 * removing any duplicate nodes. If the array contains nodes that do not belong
 * to the same document, sort order is unspecified.
 *
 * @category Helpers
 * @param nodes - Array of DOM nodes.
 * @returns Collection of unique nodes, sorted in document order.
 */
export function uniqueSort<T extends AnyNode>(nodes: T[]): T[] {
    // Keep the last occurrence of each node, as `includes(node, index + 1)` did; `filter` skips holes.
    const lastIndex = new Map<AnyNode, number | AnyNode | null>();
    for (let index = 0; index < nodes.length; index++) {
        // `Reflect.has` makes uniqueSort up to 2.9 times slower.
        if (index in nodes) lastIndex.set(nodes[index], index);
    }
    nodes = nodes.filter((node, index) => lastIndex.get(node) === index);

    // From 32 nodes on, they are found in one walk over their ancestors' children instead of being compared.
    if (nodes.length >= 32) {
        // Ancestors join `lastIndex`, mapped to their only child among them, then to minus the number of those children.
        const roots: AnyNode[] = [];
        climb: for (const node of nodes) {
            let child: AnyNode = node;
            while (true) {
                const { parent } = child;
                if (parent === null) {
                    roots.push(child);
                    continue climb;
                }
                const known = lastIndex.get(parent);
                if (known !== undefined) {
                    // One of the nodes maps to itself once it has a child among them.
                    if (typeof known === "number") {
                        lastIndex.set(parent, known < 0 ? known - 1 : parent);
                    } else if (known !== parent) lastIndex.set(parent, -2);
                    continue climb;
                }
                lastIndex.set(parent, child);
                child = parent;
            }
        }

        // Collect the nodes in document order, one tree after the other.
        const sorted: T[] = [];
        const rootOf = new Map<AnyNode, AnyNode>();
        // Children still to walk, with what `lastIndex` held for them when they were found.
        const stack: AnyNode[] = [];
        const links: (number | AnyNode)[] = [];
        walk: for (const root of roots) {
            let node = root;
            let next = lastIndex.get(root);
            while (true) {
                // An ancestor with one child among them leads straight to it.
                while (
                    typeof next === "object" &&
                    next !== null &&
                    next !== node
                ) {
                    node = next;
                    next = lastIndex.get(node);
                }
                if (next === undefined || next === null) break walk;
                // The nodes are compared with their descendants through their own children, so they read all of them.
                let count = Number.POSITIVE_INFINITY;
                if (typeof next === "number" && next < 0) {
                    count = -next;
                } else {
                    // With several trees, the sort below compares tree and position in this walk.
                    if (roots.length > 1) {
                        rootOf.set(node, root);
                        lastIndex.set(node, sorted.length);
                    }
                    sorted.push(node as T);
                    if (next !== node) count = 0;
                }

                // Other ancestors read their children only up to the last one among the nodes and their ancestors.
                if (count > 0 && hasChildren(node)) {
                    const { children } = node;
                    const start = stack.length;
                    for (
                        let index = 0;
                        count > 0 && index < children.length;
                        index++
                    ) {
                        const child = children[index];
                        const link = lastIndex.get(child);
                        if (link !== undefined) {
                            // A child found twice, or listed by a parent it does not name, ends the walk with a node missing.
                            if (link === null || child.parent !== node) {
                                break walk;
                            }
                            lastIndex.set(child, null);
                            stack.push(child);
                            links.push(link);
                            count--;
                        }
                    }
                    // The first child found is walked first.
                    for (let a = start, b = stack.length - 1; a < b; a++, b--) {
                        const child = stack[a];
                        stack[a] = stack[b];
                        stack[b] = child;
                        const link = links[a];
                        links[a] = links[b];
                        links[b] = link;
                    }
                }

                const found = stack.pop();
                if (found === undefined) continue walk;
                node = found;
                next = links.pop();
            }
        }

        // The walk misses a node that its parent's children leave out, or stops short; then all nodes are compared.
        if (sorted.length === nodes.length) {
            if (roots.length === 1) return sorted;

            // Nodes in separate trees are disconnected and compare as equal.
            nodes.sort((a, b) =>
                rootOf.get(a) === rootOf.get(b)
                    ? (lastIndex.get(a) as number) -
                      (lastIndex.get(b) as number)
                    : 0,
            );
            return nodes;
        }
    }

    nodes.sort((a, b) => {
        const relative = compareDocumentPosition(a, b);
        if (relative & DocumentPosition.PRECEDING) {
            return -1;
        }
        if (relative & DocumentPosition.FOLLOWING) {
            return 1;
        }
        return 0;
    });

    return nodes;
}
/* oxlint-enable no-labels, max-depth, typescript/no-unsafe-type-assertion */
