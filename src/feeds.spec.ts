// Runs tests for feeds

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "htmlparser2";
import { describe, expect, test } from "vitest";
import { getFeed } from "./feeds.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const documents = path.join(__dirname, "__fixtures__", "Documents");

describe("getFeed", () => {
    for (const name of fs.readdirSync(documents)) {
        test(name, async () => {
            const file = await fs.promises.readFile(
                path.join(documents, name),
                "utf8",
            );
            const document = parseDocument(file, { xmlMode: true });
            const feed = getFeed(document.children);

            expect(feed).toMatchSnapshot();
        });
    }

    test("treats a nested item as part of the outer one", () => {
        const n = 100;
        const xml = `<rss><channel>${"<item><title>i</title>".repeat(n)}${'<media:content url="u" />'.repeat(n)}${"</item>".repeat(n)}</channel></rss>`;
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);

        expect(feed?.items).toHaveLength(1);
        expect(feed?.items[0].media).toHaveLength(n);
    });

    test("takes the outermost items in HTML mode", () => {
        // In HTML mode, the unclosed metadata element contains the items.
        const xml =
            '<rss><channel><atom:link href="self" /><item><title>first</title><media:group><media:content url="one" /></media:group><item><title>nested</title><media:content url="two" /></item></item><item><title>last</title></item></channel></rss>';
        const feed = getFeed(parseDocument(xml).children);

        expect(feed?.items.map((item) => item.title)).toStrictEqual([
            "first",
            "last",
        ]);
        expect(feed?.items[0].media).toHaveLength(2);
    });
});

describe("getFeed Atom link", () => {
    test("takes the first alternate link in either spelling", () => {
        // eslint-disable-next-line unicorn/prefer-https -- RFC 4287 spells this relation with HTTP.
        const xml = `<feed><link rel="http://www.iana.org/assignments/relation/alternate" href="a"/><link rel="alternate" href="b"/></feed>`;
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);
        expect(feed?.link).toBe("a");
    });

    test("falls back to the first direct link", () => {
        const xml = `<feed><entry><link rel="alternate" href="b"/></entry><link rel="self" href="a"/><link rel="edit" href="c"/></feed>`;
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);
        expect(feed?.link).toBe("a");
    });
});

describe("getFeed Atom pubDate", () => {
    test("prefers published to the later entry update", () => {
        const xml =
            "<feed><updated>2024-06-10T12:00:00Z</updated><entry><updated>2024-06-09T12:00:00Z</updated><published>2024-01-02T03:04:05Z</published></entry><entry><published> </published><updated>2024-06-08T12:00:00Z</updated></entry><entry><content><published>2024-01-02T03:04:05Z</published></content></entry></feed>";
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);
        expect(feed?.items.map((item) => item.pubDate)).toEqual([
            new Date("2024-01-02T03:04:05Z"),
            // An empty published date falls back to the update.
            new Date("2024-06-08T12:00:00Z"),
            undefined,
        ]);
        // A published date in the content is not the entry's.
        expect(feed?.items[2]).not.toHaveProperty("pubDate");
        expect(feed?.updated).toEqual(new Date("2024-06-10T12:00:00Z"));
    });

    test("reads published when the entry has no updated element", () => {
        const xml =
            "<feed><entry><published>2024-01-02T03:04:05Z</published></entry></feed>";
        const feed = getFeed(parseDocument(xml, { xmlMode: true }).children);
        expect(feed?.items[0].pubDate).toEqual(
            new Date("2024-01-02T03:04:05Z"),
        );
    });
});

describe("getFeed media content", () => {
    test("preserves fractional rates and durations", () => {
        const xml = `<rss><channel><item><media:content bitrate="128.5" framerate="29.97" samplingrate="44.1" duration="185.25" fileSize="12345" channels="2" height="720" width="1280"/></item></channel></rss>`;

        const media = getFeed(parseDocument(xml, { xmlMode: true }).children)
            ?.items[0].media[0];

        // Entries, so that the property order is checked too.
        expect(Object.entries(media ?? {})).toEqual(
            Object.entries({
                medium: undefined,
                isDefault: false,
                fileSize: 12_345,
                bitrate: 128.5,
                framerate: 29.97,
                samplingrate: 44.1,
                channels: 2,
                duration: 185.25,
                height: 720,
                width: 1280,
            }),
        );
    });
});
