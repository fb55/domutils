import { type AnyNode, type Element, isTag } from "domhandler";

import { getElementsByTagName } from "./legacy.js";
import { textContent } from "./stringify.js";

/**
 * The medium of a media item.
 *
 * @category Feeds
 */
export type FeedItemMediaMedium =
    | "image"
    | "audio"
    | "video"
    | "document"
    | "executable";

/**
 * The type of a media item.
 *
 * @category Feeds
 */
export type FeedItemMediaExpression = "sample" | "full" | "nonstop";

/**
 * A media item of a feed entry.
 *
 * @category Feeds
 */
export interface FeedItemMedia {
    medium: FeedItemMediaMedium | undefined;
    isDefault: boolean;
    url?: string;
    fileSize?: number;
    type?: string;
    expression?: FeedItemMediaExpression;
    bitrate?: number;
    framerate?: number;
    samplingrate?: number;
    channels?: number;
    duration?: number;
    height?: number;
    width?: number;
    lang?: string;
}

/**
 * An entry of a feed.
 *
 * @category Feeds
 */
export interface FeedItem {
    id?: string;
    title?: string;
    link?: string;
    description?: string;
    pubDate?: Date;
    media: FeedItemMedia[];
}

/**
 * The root of a feed.
 *
 * @category Feeds
 */
export interface Feed {
    type: string;
    id?: string;
    title?: string;
    link?: string;
    description?: string;
    updated?: Date;
    author?: string;
    items: FeedItem[];
}

/**
 * Get the feed object from the root of a DOM tree.
 *
 * @category Feeds
 * @param document The DOM to extract the feed from.
 * @returns The feed.
 */
export function getFeed(document: AnyNode[]): Feed | null {
    const feedRoot = getOneElement(isValidFeed, document);

    if (!feedRoot) return null;
    if (feedRoot.name === "feed") return getAtomFeed(feedRoot);
    return getRssFeed(feedRoot);
}

/**
 * Parse an Atom feed.
 *
 * @param feedRoot The root of the feed.
 * @returns The parsed feed.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- Infer the return type from the typed feed object.
function getAtomFeed(feedRoot: Element) {
    const childs = feedRoot.children;

    const feed: Feed = {
        type: "atom",
        items: getElementsByTagName("entry", childs).map((item) => {
            const { children } = item;
            const entry: FeedItem = { media: getMediaElements(children) };

            addConditionally(entry, "id", "id", children);
            addConditionally(entry, "title", "title", children);

            const href = getAtomLink(children);
            // oxlint-disable-next-line typescript/strict-boolean-expressions -- Treat empty link URLs as absent.
            if (href) {
                entry.link = href;
            }

            const description =
                fetch("summary", children) || fetch("content", children);
            if (description) {
                entry.description = description;
            }

            const pubDate =
                fetch("published", children) || fetch("updated", children);
            if (pubDate) {
                entry.pubDate = new Date(pubDate);
            }

            return entry;
        }),
    };

    addConditionally(feed, "id", "id", childs);
    addConditionally(feed, "title", "title", childs);
    const href = getAtomLink(childs);
    // oxlint-disable-next-line typescript/strict-boolean-expressions -- Treat empty link URLs as absent.
    if (href) {
        feed.link = href;
    }
    addConditionally(feed, "description", "subtitle", childs);

    const updated = fetch("updated", childs);
    if (updated) {
        feed.updated = new Date(updated);
    }

    addConditionally(feed, "author", "email", childs, true);

    return feed;
}

/**
 * Parse a RSS feed.
 *
 * @param feedRoot The root of the feed.
 * @returns The parsed feed.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- Infer the return type from the typed feed object.
function getRssFeed(feedRoot: Element) {
    const childs = getOneElement("channel", feedRoot.children)?.children ?? [];

    const feed: Feed = {
        // oxlint-disable-next-line unicorn/prefer-string-slice, typescript/no-deprecated -- Keep the existing feed type extraction.
        type: feedRoot.name.substr(0, 3),
        id: "",
        items: getElementsByTagName("item", feedRoot.children).map(
            (item: Element) => {
                const { children } = item;
                const entry: FeedItem = { media: getMediaElements(children) };
                addConditionally(entry, "id", "guid", children);
                addConditionally(entry, "title", "title", children);
                addConditionally(entry, "link", "link", children);
                addConditionally(entry, "description", "description", children);
                const pubDate =
                    fetch("pubDate", children) || fetch("dc:date", children);
                if (pubDate) entry.pubDate = new Date(pubDate);

                return entry;
            },
        ),
    };

    addConditionally(feed, "title", "title", childs);
    addConditionally(feed, "link", "link", childs);
    addConditionally(feed, "description", "description", childs);

    const updated = fetch("lastBuildDate", childs);
    if (updated) {
        feed.updated = new Date(updated);
    }

    addConditionally(feed, "author", "managingEditor", childs, true);

    return feed;
}

const MEDIA_KEYS_STRING = ["url", "type", "lang"] as const;
const MEDIA_NUMBERS = [
    ["fileSize", Number.parseInt],
    ["bitrate", Number.parseFloat],
    ["framerate", Number.parseFloat],
    ["samplingrate", Number.parseFloat],
    ["channels", Number.parseInt],
    ["duration", Number.parseFloat],
    ["height", Number.parseInt],
    ["width", Number.parseInt],
] as const;

/**
 * Get all media elements of a feed item.
 *
 * @param where Nodes to search in.
 * @returns Media elements.
 */
function getMediaElements(where: AnyNode[]): FeedItemMedia[] {
    return getElementsByTagName("media:content", where).map((element) => {
        const { attribs } = element;

        const media: FeedItemMedia = {
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Preserve unrecognized medium values from feeds.
            medium: attribs["medium"] as FeedItemMediaMedium | undefined,
            // oxlint-disable-next-line no-implicit-coercion -- Preserve truthiness for the isDefault attribute.
            isDefault: !!attribs["isDefault"],
        };

        for (const attrib of MEDIA_KEYS_STRING) {
            const value = attribs[attrib];
            if (value) media[attrib] = value;
        }

        for (const [attrib, parse] of MEDIA_NUMBERS) {
            const value = attribs[attrib];
            if (value) media[attrib] = parse(value, 10);
        }

        if (attribs["expression"]) {
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Preserve unrecognized expression values from feeds.
            media.expression = attribs["expression"] as FeedItemMediaExpression;
        }

        return media;
    });
}

/**
 * Get one element by tag name.
 *
 * @param tagName Tag name to look for
 * @param node Node to search in
 * @returns The element or null
 */
function getOneElement(
    tagName: string | ((name: string) => boolean),
    node: AnyNode[],
): Element | null {
    return getElementsByTagName(tagName, node, true, 1)[0];
}

// RFC 4287 spells this relation with HTTP.
const ATOM_ALTERNATE = "http://www.iana.org/assignments/relation/alternate";

/**
 * Get the page an Atom feed or entry points to: the first `alternate` link
 * (a link without `rel` is `alternate`, and RFC 4287 also writes it as an
 * IANA URI), else the first link.
 *
 * @param nodes Children of the feed or entry.
 * @returns The link's `href`, if any.
 */
function getAtomLink(nodes: AnyNode[]): string | undefined {
    let first: Element | undefined;
    for (const node of nodes) {
        if (!isTag(node) || node.name !== "link") continue;
        const { rel: relation } = node.attribs;
        if (
            !relation ||
            relation === "alternate" ||
            relation === ATOM_ALTERNATE
        ) {
            return node.attribs["href"];
        }
        first ??= node;
    }
    return first?.attribs["href"];
}

/**
 * Get the text content of an element with a certain tag name.
 *
 * @param tagName Tag name to look for.
 * @param where Node to search in.
 * @param shouldRecurse Whether to recurse into child nodes.
 * @returns The text content of the element.
 */
function fetch(
    tagName: string,
    where: AnyNode | AnyNode[],
    shouldRecurse = false,
): string {
    return textContent(
        getElementsByTagName(tagName, where, shouldRecurse, 1),
    ).trim();
}

/**
 * Adds a property to an object if it has a value.
 *
 * @param object Object to be extended.
 * @param property Property name.
 * @param tagName Tag name that contains the conditionally added property.
 * @param where Element to search for the property.
 * @param shouldRecurse Whether to recurse into child nodes.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- This helper only updates the target object.
function addConditionally<Key extends PropertyKey>(
    object: Partial<Record<Key, string>>,
    property: Key,
    tagName: string,
    where: AnyNode[],
    shouldRecurse = false,
) {
    const value = fetch(tagName, where, shouldRecurse);
    if (value) object[property] = value;
}

/**
 * Checks if an element is a feed root node.
 *
 * @param value The name of the element to check.
 * @returns Whether an element is a feed root node.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- Infer the boolean result from the membership check.
function isValidFeed(value: string) {
    return ["rss", "feed", "rdf:RDF"].includes(value);
}
