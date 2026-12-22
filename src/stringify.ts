import renderHTML, { type DomSerializerOptions } from "dom-serializer";
import { ElementType } from "domelementtype";
import {
    type AnyNode,
    hasChildren,
    isCDATA,
    isComment,
    isDocument,
    isTag,
    isText,
} from "domhandler";

/**
 * @category Stringify
 * @deprecated Use the `dom-serializer` module directly.
 * @param node - Node to get the outer HTML of.
 * @param options - Options for serialization.
 * @returns `node`'s outer HTML.
 */
export function getOuterHTML(
    node: AnyNode | ArrayLike<AnyNode>,
    options?: DomSerializerOptions,
): string {
    return renderHTML(node, options);
}

/**
 * @category Stringify
 * @deprecated Use the `dom-serializer` module directly.
 * @param node - Node to get the inner HTML of.
 * @param options - Options for serialization.
 * @returns `node`'s inner HTML.
 */
export function getInnerHTML(
    node: AnyNode,
    options?: DomSerializerOptions,
): string {
    return hasChildren(node)
        ? node.children.map((child) => renderHTML(child, options)).join("")
        : "";
}

/**
 * Get a node's inner text. Same as `textContent`, but inserts newlines for `<br>` tags. Ignores comments.
 *
 * @category Stringify
 * @deprecated Use `textContent` instead.
 * @param node - Node to get the inner text of.
 * @returns `node`'s inner text.
 */
export function getText(node: AnyNode | AnyNode[]): string {
    return collectText(node, "getText");
}

/**
 * Get a node's text content. Ignores comments and, as browsers do, the
 * content of `<template>` elements.
 *
 * @category Stringify
 * @param node - Node to get the text content of.
 * @returns `node`'s text content.
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/Node/textContent}
 */
export function textContent(node: AnyNode | AnyNode[]): string {
    return collectText(node, "textContent");
}

/**
 * Get a node's inner text, ignoring `<script>` and `<style>` tags. Ignores comments.
 *
 * @category Stringify
 * @param node - Node to get the inner text of.
 * @returns `node`'s inner text.
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/API/Node/innerText}
 */
export function innerText(node: AnyNode | AnyNode[]): string {
    if (Array.isArray(node)) return node.map(innerText).join("");
    // Only expand a top-level document; nested ones hold `<template>` content.
    return collectText(
        node.type === ElementType.Root ? node.children : node,
        "innerText",
    );
}

/**
 * Concatenates the text of `node` and its descendants.
 *
 * @param node - Node or nodes to read; holes in sparse arrays are skipped.
 * @param rule - The text function whose rules apply to each node.
 * @returns The text of `node`.
 */
function collectText(
    node: AnyNode | (AnyNode | undefined)[],
    rule: TextRule,
): string {
    let nodes = Array.isArray(node) ? node : readNode(node, rule);
    if (typeof nodes === "string") return nodes;
    let end = nodes.length;
    if (end === 0) return "";
    let text = "";
    // Joining pieces once is faster than `+=` on wide child lists.
    let parts: string[] | undefined = end > 1024 ? [] : undefined;
    const parents: (AnyNode | undefined)[][] = [];
    const indices: number[] = [];
    // Each list is read up to the length it had when the walk entered it.
    const ends: number[] = [];
    let depth = 0;
    let index = 0;
    while (true) {
        if (index >= end) {
            if (depth === 0) return parts ? parts.join("") : text;
            nodes = parents[--depth];
            index = indices[depth];
            end = ends[depth];
            continue;
        }
        const current = nodes[index++];
        if (current === undefined) continue;
        const result = readNode(current, rule);
        if (typeof result === "string") {
            if (parts) {
                if (result.length > 0) parts.push(result);
            } else text += result;
        } else if (result.length > 0) {
            if (index < end) {
                parents[depth] = nodes;
                indices[depth] = index;
                ends[depth++] = end;
            }
            nodes = result;
            end = nodes.length;
            index = 0;
            if (!parts && end > 1024) parts = [text];
        }
    }
}

type TextRule = "getText" | "textContent" | "innerText";

/**
 * @param node - Node to read.
 * @param rule - The text function whose rules apply.
 * @returns The text of `node` itself, or the children its text is made of.
 */
function readNode(node: AnyNode, rule: TextRule): string | AnyNode[] {
    if (isText(node)) return node.data;
    if (rule === "getText") {
        if (isTag(node)) return node.name === "br" ? "\n" : node.children;
        return isCDATA(node) ? node.children : "";
    }
    if (rule === "textContent") {
        if (node.type === ElementType.Tag) {
            // The parse5 htmlparser2 adapter keeps a `<template>`'s content as a child document.
            return node.name === "template"
                ? node.children.filter((child) => !isDocument(child))
                : node.children;
        }
        return !isComment(node) && hasChildren(node) ? node.children : "";
    }
    return (node.type === ElementType.Tag || isCDATA(node)) && hasChildren(node)
        ? node.children
        : "";
}
