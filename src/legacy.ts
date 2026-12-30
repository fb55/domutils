import type { ElementType } from "domelementtype";
import { type AnyNode, type Element, isTag, isText } from "domhandler";

import { filter, findOne } from "./querying.js";
import { getAttributeValue } from "./traversal.js";

type TestType = (element: AnyNode) => boolean;

/** Class names are separated by ASCII whitespace only, `\s` would match more. */
const classSeparators = " \t\n\f\r";
const reClassNames = new RegExp(`[^${classSeparators}]+`, "gu");

/**
 * An object with keys to check elements against. If a key is `tag_name`,
 * `tag_type` or `tag_contains`, it will check the value against that specific
 * value. Otherwise, it will check an attribute with the key's name.
 *
 * @category Legacy Query Functions
 */
export interface TestElementOpts {
    tag_name?: string | ((name: string) => boolean);
    tag_type?: string | ((name: string) => boolean);
    tag_contains?: string | ((data?: string) => boolean);
    [attributeName: string]:
        | undefined
        | string
        | ((attributeValue: string) => boolean);
}

/**
 * A map of functions to check nodes against.
 */
const Checks: Record<string, (value: TestElementOpts[string]) => TestType> & {
    tag_type: (
        value: string | undefined | ((type: ElementType) => boolean),
    ) => TestType;
} = {
    tag_name(name) {
        if (typeof name === "function") {
            return (element: AnyNode) => isTag(element) && name(element.name);
        }
        if (name === "*") {
            return isTag;
        }
        return (element: AnyNode) => isTag(element) && element.name === name;
    },
    tag_type(type) {
        if (typeof type === "function") {
            return (element: AnyNode) => type(element.type);
        }
        return (element: AnyNode) => element.type === type;
    },
    tag_contains(data) {
        if (typeof data === "function") {
            return (element: AnyNode) => isText(element) && data(element.data);
        }
        return (element: AnyNode) => isText(element) && element.data === data;
    },
};

/**
 * Returns a function to check whether a node has an attribute with a particular
 * value.
 *
 * @param attrib - Attribute to check.
 * @param value - Attribute value to look for.
 * @returns A function to check whether the a node has an attribute with a
 *   particular value.
 */
function getAttribCheck(
    attrib: string,
    value: undefined | string | ((value: string) => boolean),
): TestType {
    if (typeof value === "function") {
        return (element: AnyNode) =>
            isTag(element) &&
            /*
             * Absent attributes are passed as `undefined`, although the declared parameter type is `string`.
             * TODO(next major): Type the parameter of attribute predicates in `TestElementOpts` as `string | undefined`.
             */
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- TODO(next major): Type the attribute predicate parameters of `TestElementOpts`, `getElementById` and `getElementsByClassName` as `string | undefined`, then drop this cast.
            value(getAttributeValue(element, attrib) as string);
    }
    return (element: AnyNode) =>
        isTag(element) && getAttributeValue(element, attrib) === value;
}

/**
 * Returns a function that returns `true` if either of the input functions
 * returns `true` for a node.
 *
 * @param isFirstMatch - First function to combine.
 * @param isSecondMatch - Second function to combine.
 * @returns A function taking a node and returning `true` if either of the input
 *   functions returns `true` for the node.
 */
function combineFuncs(
    isFirstMatch: TestType,
    isSecondMatch: TestType,
): TestType {
    return (element: AnyNode) =>
        isFirstMatch(element) || isSecondMatch(element);
}

/**
 * Returns a function that executes all checks in `options` and returns `true`
 * if any of them match a node.
 *
 * @param options - An object describing nodes to look for.
 * @returns A function that executes all checks in `options` and returns `true`
 *   if any of them match a node.
 */
function compileTest(options: TestElementOpts): TestType | null {
    const funcs = Object.entries(options).map(([key, value]) =>
        Object.hasOwn(Checks, key)
            ? Checks[key](value)
            : getAttribCheck(key, value),
    );

    // oxlint-disable-next-line unicorn/no-array-callback-reference -- `combineFuncs` ignores the index and the array.
    return funcs.length === 0 ? null : funcs.reduce(combineFuncs);
}

/**
 * Checks whether a node matches the description in `options`.
 *
 * @category Legacy Query Functions
 * @param options - An object describing nodes to look for.
 * @param node - The element to test.
 * @returns Whether the element matches the description in `options`.
 */
export function testElement(options: TestElementOpts, node: AnyNode): boolean {
    const test = compileTest(options);
    return test ? test(node) : true;
}

/**
 * Returns all nodes that match `options`.
 *
 * @category Legacy Query Functions
 * @param options - An object describing nodes to look for.
 * @param nodes - Nodes to search through.
 * @param shouldRecurse - Also consider child nodes.
 * @param limit - Maximum number of nodes to return.
 * @returns All nodes that match `options`.
 */
export function getElements(
    options: TestElementOpts,
    nodes: AnyNode | AnyNode[],
    shouldRecurse: boolean,
    limit: number = Number.POSITIVE_INFINITY,
): AnyNode[] {
    const test = compileTest(options);
    return test ? filter(test, nodes, shouldRecurse, limit) : [];
}

/**
 * Returns the node with the supplied ID.
 *
 * @category Legacy Query Functions
 * @param id - The unique ID attribute value to look for.
 * @param nodes - Nodes to search through.
 * @param shouldRecurse - Also consider child nodes.
 * @returns The node with the supplied ID.
 */
export function getElementById(
    id: string | ((id: string) => boolean),
    nodes: AnyNode | AnyNode[],
    shouldRecurse = true,
): Element | null {
    return findOne(getAttribCheck("id", id), nodes, shouldRecurse);
}

/**
 * Returns all nodes with the supplied `tagName`.
 *
 * @category Legacy Query Functions
 * @param tagName - Tag name to search for.
 * @param nodes - Nodes to search through.
 * @param shouldRecurse - Also consider child nodes.
 * @param limit - Maximum number of nodes to return.
 * @returns All nodes with the supplied `tagName`.
 */
export function getElementsByTagName(
    tagName: string | ((name: string) => boolean),
    nodes: AnyNode | AnyNode[],
    shouldRecurse = true,
    limit: number = Number.POSITIVE_INFINITY,
): Element[] {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The boolean callback only accepts nodes that pass isTag, but can also reject elements by name.
    return filter(
        Checks["tag_name"](tagName),
        nodes,
        shouldRecurse,
        limit,
    ) as Element[];
}

/**
 * Returns all nodes with the supplied class names.
 *
 * @category Legacy Query Functions
 * @param className - Class names to search for, separated by ASCII whitespace.
 *   A node matches if it has all of them, in any order; a string without class
 *   names matches nothing. A function is called with the whole `class`
 *   attribute instead.
 * @param nodes - Nodes to search through.
 * @param shouldRecurse - Also consider child nodes.
 * @param limit - Maximum number of nodes to return.
 * @returns All nodes with the supplied class names.
 */
export function getElementsByClassName(
    className: string | ((name: string) => boolean),
    nodes: AnyNode | AnyNode[],
    shouldRecurse = true,
    limit: number = Number.POSITIVE_INFINITY,
): Element[] {
    let isMatch = className;

    if (typeof className === "string") {
        const classNames = className.match(reClassNames);
        if (!classNames) return [];

        isMatch = (value: string | undefined): boolean =>
            value !== undefined &&
            classNames.every((name) => {
                for (
                    let index = value.indexOf(name);
                    index >= 0;
                    index = value.indexOf(name, index + name.length)
                ) {
                    // At either edge charAt returns "", which is also a token boundary.
                    if (
                        classSeparators.includes(value.charAt(index - 1)) &&
                        classSeparators.includes(
                            value.charAt(index + name.length),
                        )
                    ) {
                        return true;
                    }
                }
                return false;
            });
    }

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The boolean callback only accepts nodes that pass isTag, but can also reject elements by class.
    return filter(
        getAttribCheck("class", isMatch),
        nodes,
        shouldRecurse,
        limit,
    ) as Element[];
}

/**
 * Returns all nodes with the supplied `type`.
 *
 * @category Legacy Query Functions
 * @param type - Element type to look for.
 * @param nodes - Nodes to search through.
 * @param shouldRecurse - Also consider child nodes.
 * @param limit - Maximum number of nodes to return.
 * @returns All nodes with the supplied `type`.
 */
export function getElementsByTagType(
    type: ElementType | ((type: ElementType) => boolean),
    nodes: AnyNode | AnyNode[],
    shouldRecurse = true,
    limit: number = Number.POSITIVE_INFINITY,
): AnyNode[] {
    return filter(Checks.tag_type(type), nodes, shouldRecurse, limit);
}
