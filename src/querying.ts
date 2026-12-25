import {
    type AnyNode,
    type Element,
    hasChildren,
    isTag,
    type ParentNode,
} from "domhandler";

/**
 * Search a node and its children for nodes passing a test function. If `node` is not an array, it will be wrapped in one.
 *
 * @category Querying
 * @param isMatch - Function to test nodes on.
 * @param node - Node to search. Will be included in the result set if it matches.
 * @param shouldRecurse - Also consider child nodes.
 * @param limit - Maximum number of nodes to return.
 * @returns All nodes passing `isMatch`.
 */
export function filter<T extends AnyNode>(
    isMatch: (element: AnyNode) => element is T,
    node: AnyNode | AnyNode[],
    shouldRecurse?: boolean,
    limit?: number,
): T[];
export function filter(
    isMatch: (element: AnyNode) => boolean,
    node: AnyNode | AnyNode[],
    shouldRecurse?: boolean,
    limit?: number,
): AnyNode[];
export function filter(
    isMatch: (element: AnyNode) => boolean,
    node: AnyNode | AnyNode[],
    shouldRecurse = true,
    limit: number = Number.POSITIVE_INFINITY,
): AnyNode[] {
    return find(
        isMatch,
        Array.isArray(node) ? node : [node],
        shouldRecurse,
        limit,
    );
}

/**
 * Search an array of nodes and their children for nodes passing a test function.
 *
 * @category Querying
 * @param isMatch - Function to test nodes on.
 * @param nodes - Array of nodes to search.
 * @param shouldRecurse - Also consider child nodes.
 * @param limit - Maximum number of nodes to return.
 * @returns All nodes passing `isMatch`.
 */
export function find<T extends AnyNode>(
    isMatch: (element: AnyNode) => element is T,
    nodes: AnyNode[] | ParentNode,
    shouldRecurse: boolean,
    limit: number,
): T[];
export function find(
    isMatch: (element: AnyNode) => boolean,
    nodes: AnyNode[] | ParentNode,
    shouldRecurse: boolean,
    limit: number,
): AnyNode[];
export function find(
    isMatch: (element: AnyNode) => boolean,
    nodes: AnyNode[] | ParentNode,
    shouldRecurse: boolean,
    limit: number,
): AnyNode[] {
    const result: AnyNode[] = [];
    if (limit <= 0) return result;

    if (!shouldRecurse) {
        const searchedNodes = Array.isArray(nodes) ? nodes : [nodes];
        // oxlint-disable-next-line typescript/prefer-for-of -- indices and the live length, as the stack below reads them
        for (let index = 0; index < searchedNodes.length; index++) {
            const node = searchedNodes[index];
            if (!isMatch(node)) continue;
            if (limit === 1) return [node];
            result.push(node);
            if (result.length >= limit) break;
        }
        return result;
    }
    /** Stack of the arrays we are looking at. */
    const nodeStack: AnyNode[][] = [Array.isArray(nodes) ? nodes : [nodes]];
    /** Stack of the indices within the arrays. */
    const indexStack = [0];

    while (true) {
        const top = nodeStack.length - 1;

        // First, check if the current array has any more elements to look at.
        if (indexStack[top] >= nodeStack[top].length) {
            // If we have no more arrays to look at, we are done.
            if (indexStack.length === 1) {
                return result;
            }

            // Otherwise, remove the current array from the stack.
            nodeStack.pop();
            indexStack.pop();

            // Loop back to the start to continue with the next array.
            continue;
        }

        const element = nodeStack[top][indexStack[top]++];

        if (isMatch(element)) {
            result.push(element);
            if (--limit <= 0) return result;
        }

        if (hasChildren(element) && element.children.length > 0) {
            /*
             * Add the children to the stack. We are depth-first, so this is
             * the next array we look at.
             */
            indexStack.push(0);
            nodeStack.push(element.children);
        }
    }
}

/**
 * Finds one element in a tree that passes a test.
 *
 * @category Querying
 * @param isMatch - Function to test nodes on.
 * @param nodes - Node or array of nodes to search.
 * @param shouldRecurse - Also consider child nodes.
 * @returns The first node that passes `isMatch`.
 */
export function findOne<T extends Element>(
    isMatch: (element: Element) => element is T,
    nodes: AnyNode[] | ParentNode,
    shouldRecurse?: boolean,
): T | null;
export function findOne(
    isMatch: (element: Element) => boolean,
    nodes: AnyNode[] | ParentNode,
    shouldRecurse?: boolean,
): Element | null;
export function findOne(
    isMatch: (element: Element) => boolean,
    nodes: AnyNode[] | ParentNode,
    shouldRecurse = true,
): Element | null {
    const searchedNodes = Array.isArray(nodes) ? nodes : [nodes];
    for (const node of searchedNodes) {
        if (isTag(node) && isMatch(node)) return node;
        if (!(shouldRecurse && hasChildren(node))) continue;
        const { children } = node;
        if (children.length > 0) {
            const found = findOneNested(isMatch, children, 1);
            if (found) return found;
        }
    }
    return null;
}

/**
 * `findOne` that recurses for the first levels of nesting only.
 *
 * @param isMatch - Function to test nodes on.
 * @param nodes - Array of nodes to search.
 * @param depth - Number of levels above `nodes` that were searched recursively.
 * @returns The first node that passes `isMatch`.
 */
function findOneNested(
    isMatch: (element: Element) => boolean,
    nodes: AnyNode[],
    depth: number,
): Element | null {
    if (depth > 256) {
        // One iterator and its `next` per open child list, innermost last, as `for...of` reads them.
        const root = nodes[Symbol.iterator]();
        // oxlint-disable-next-line typescript/unbound-method -- `next` is read once and called on its iterator, as `for...of` does.
        const stack = [{ iterator: root, next: root.next }];
        let found: Element | null = null;
        let failure: { error: unknown } | undefined;
        try {
            while (stack.length > 0) {
                // Off the stack while read: `for...of` does not close an iterator whose `next` or result throws.
                // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The loop condition keeps the stack non-empty.
                const list = stack.pop() as (typeof stack)[number];
                const next = Reflect.apply(list.next, list.iterator, []);
                // oxlint-disable-next-line typescript/strict-boolean-expressions -- `for...of` treats a missing `done` as false.
                if (next.done) continue;
                const node = next.value;
                stack.push(list);
                if (isTag(node) && isMatch(node)) {
                    found = node;
                    break;
                }
                if (!hasChildren(node)) continue;
                const { children } = node;
                if (children.length > 0) {
                    const iterator = children[Symbol.iterator]();
                    // oxlint-disable-next-line typescript/unbound-method -- `next` is read once and called on its iterator, as `for...of` does.
                    stack.push({ iterator, next: iterator.next });
                }
            }
        } catch (error) {
            failure = { error };
        }
        // Close the open lists innermost first; as with nested `for...of`, the first error wins.
        while (stack.length > 0) {
            try {
                stack.pop()?.iterator.return?.();
            } catch (error) {
                failure ??= { error };
            }
        }
        if (failure) throw failure.error;
        return found;
    }

    for (const node of nodes) {
        if (isTag(node) && isMatch(node)) {
            return node;
        }
        if (!hasChildren(node)) continue;
        const { children } = node;
        if (children.length > 0) {
            const found = findOneNested(isMatch, children, depth + 1);
            if (found) return found;
        }
    }

    return null;
}

/**
 * Checks if a tree of nodes contains at least one node passing a test.
 *
 * @category Querying
 * @param isMatch - Function to test nodes on.
 * @param nodes - Array of nodes to search.
 * @returns Whether a tree of nodes contains at least one node passing the test.
 */
export function existsOne(
    isMatch: (element: Element) => boolean,
    nodes: AnyNode[] | ParentNode,
): boolean {
    return findOne(isMatch, nodes) !== null;
}

/**
 * Search an array of nodes and their children for elements passing a test function.
 *
 * Same as `find`, but limited to elements and with less options, leading to reduced complexity.
 *
 * @category Querying
 * @param isMatch - Function to test nodes on.
 * @param nodes - Array of nodes to search.
 * @returns All nodes passing `isMatch`.
 */
export function findAll<T extends Element>(
    isMatch: (element: Element) => element is T,
    nodes: AnyNode[] | ParentNode,
): T[];
export function findAll(
    isMatch: (element: Element) => boolean,
    nodes: AnyNode[] | ParentNode,
): Element[];
export function findAll(
    isMatch: (element: Element) => boolean,
    nodes: AnyNode[] | ParentNode,
): Element[] {
    const result = [];
    const nodeStack = [Array.isArray(nodes) ? nodes : [nodes]];
    const indexStack = [0];

    while (true) {
        const top = nodeStack.length - 1;

        if (indexStack[top] >= nodeStack[top].length) {
            if (nodeStack.length === 1) {
                return result;
            }

            // Otherwise, remove the current array from the stack.
            nodeStack.pop();
            indexStack.pop();

            // Loop back to the start to continue with the next array.
            continue;
        }

        const element = nodeStack[top][indexStack[top]++];

        if (isTag(element) && isMatch(element)) result.push(element);

        if (hasChildren(element) && element.children.length > 0) {
            indexStack.push(0);
            nodeStack.push(element.children);
        }
    }
}
